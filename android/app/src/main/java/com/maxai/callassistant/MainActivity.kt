package com.maxai.callassistant

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Android host Activity wrapping MAX AI inside a hardened HTTPS-only WebView
 * and injecting window.MAXCallAssistantBridge connected to CallStateRegistry,
 * MaxInCallService, and MaxCallScreeningService.
 */
class MainActivity : AppCompatActivity(), CallStateRegistry.Listener {
    companion object {
        const val EXTRA_OPEN_CALL_PERMISSION = "extra_open_call_permission"
        private const val RAW_BRIDGE_NAME = "MAXNativeBridgeRaw"
    }

    private lateinit var webView: WebView
    private var allowedHost: String = ""
    private var pendingPermRequestId: String? = null
    private var pendingPermName: String? = null
    private var pendingRoleRequestId: String? = null

    private val runtimePermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        val reqId = pendingPermRequestId
        val status = if (granted) "granted" else "denied"
        pendingPermRequestId = null
        pendingPermName = null
        if (reqId != null) {
            resolveJsPromise(reqId, JSONObject.quote(status))
        }
    }

    private val roleLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val reqId = pendingRoleRequestId
        pendingRoleRequestId = null
        if (reqId != null) {
            val granted = result.resultCode == RESULT_OK
            resolveJsPromise(reqId, if (granted) "true" else "false")
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val appUrl = BuildConfig.MAX_APP_URL
        allowedHost = Uri.parse(appUrl).host.orEmpty()

        webView = WebView(this)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            setSupportMultipleWindows(false)
        }

        val jsBridge = MaxCallAssistantJsBridge(
            context = this,
            onRequestPermission = { reqId, permName ->
                runOnUiThread {
                    if (ContextCompat.checkSelfPermission(
                            this,
                            permName,
                        ) == PackageManager.PERMISSION_GRANTED
                    ) {
                        resolveJsPromise(reqId, JSONObject.quote("granted"))
                    } else {
                        pendingPermRequestId?.let { prev ->
                            resolveJsPromise(prev, JSONObject.quote("denied"))
                        }
                        AndroidRoleAndPermissionHelper.markPermissionRequested(this, permName)
                        pendingPermRequestId = reqId
                        pendingPermName = permName
                        runtimePermLauncher.launch(permName)
                    }
                }
            },
            onRequestRole = { reqId, roleType ->
                runOnUiThread {
                    val intent = AndroidRoleAndPermissionHelper.buildRoleRequestIntent(this, roleType)
                    if (intent == null) {
                        resolveJsPromise(reqId, "false")
                    } else {
                        pendingRoleRequestId?.let { prev ->
                            resolveJsPromise(prev, "false")
                        }
                        pendingRoleRequestId = reqId
                        roleLauncher.launch(intent)
                    }
                }
            },
        )
        webView.addJavascriptInterface(jsBridge, RAW_BRIDGE_NAME)

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                // Only grant mic/camera WebRTC permissions to the exact trusted MAX AI HTTPS origin
                val reqHost = request.origin?.host.orEmpty()
                if (reqHost == allowedHost && request.origin?.scheme == "https") {
                    request.grant(request.resources)
                } else {
                    request.deny()
                }
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean {
                val host = request.url.host.orEmpty()
                val scheme = request.url.scheme.orEmpty()
                // Lock navigation to trusted MAX AI HTTPS origin inside the bridge WebView
                if (scheme == "https" && host == allowedHost) {
                    return false
                }
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                } catch (_: ActivityNotFoundException) {
                    // Ignore unsupported URI schemes safely
                }
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                super.onPageFinished(view, url)
                val pageUri = Uri.parse(url)
                if (pageUri.scheme == "https" && pageUri.host == allowedHost) {
                    injectMaxCallAssistantBridge()
                }
            }
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            },
        )

        CallStateRegistry.addListener(this)
        webView.loadUrl(appUrl)
    }

    override fun onDestroy() {
        CallStateRegistry.removeListener(this)
        webView.removeJavascriptInterface(RAW_BRIDGE_NAME)
        webView.destroy()
        super.onDestroy()
    }

    override fun onIncomingCall(info: TrackedCallInfo) {
        val payload = JSONObject().apply {
            put("callId", info.callId)
            info.callerName?.let { put("callerName", it) }
            info.callerNumber?.let { put("callerNumber", it) }
            put("source", info.source)
            put("detectedAt", info.detectedAt)
            put("hasAudioBridge", info.hasAudioBridge)
        }
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__MAX_CALL_DISPATCH_INCOMING__ && window.__MAX_CALL_DISPATCH_INCOMING__($payload);",
                null,
            )
        }
    }

    override fun onCallEnded(callId: String) {
        val quoted = JSONObject.quote(callId)
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__MAX_CALL_DISPATCH_ENDED__ && window.__MAX_CALL_DISPATCH_ENDED__($quoted);",
                null,
            )
        }
    }

    private fun resolveJsPromise(requestId: String, jsonLiteral: String) {
        val quotedId = JSONObject.quote(requestId)
        webView.evaluateJavascript(
            "window.__MAX_CALL_RESOLVE__ && window.__MAX_CALL_RESOLVE__($quotedId, $jsonLiteral);",
            null,
        )
    }

    private fun injectMaxCallAssistantBridge() {
        val script = """
            (function () {
              if (window.MAXCallAssistantBridge || !window.$RAW_BRIDGE_NAME) return;
              var raw = window.$RAW_BRIDGE_NAME;
              var incomingListeners = new Set();
              var endedListeners = new Set();
              var pending = {};
              var seq = 0;

              window.__MAX_CALL_DISPATCH_INCOMING__ = function (evt) {
                incomingListeners.forEach(function (fn) {
                  try { fn(evt); } catch (e) {}
                });
              };
              window.__MAX_CALL_DISPATCH_ENDED__ = function (callId) {
                endedListeners.forEach(function (fn) {
                  try { fn(callId); } catch (e) {}
                });
              };
              window.__MAX_CALL_RESOLVE__ = function (id, value) {
                if (pending[id]) {
                  pending[id](value);
                  delete pending[id];
                }
              };

              function parseSafe(str, fallback) {
                try { return JSON.parse(str); } catch (e) { return fallback; }
              }

              window.MAXCallAssistantBridge = {
                version: '1.0.0',
                getCapabilities: function () {
                  return parseSafe(raw.getCapabilitiesJson(), {});
                },
                answerCall: function (callId) {
                  return Promise.resolve(parseSafe(raw.answerCallJson(String(callId || '')), { ok: false, error: 'Bridge error' }));
                },
                declineCall: function (callId) {
                  return Promise.resolve(parseSafe(raw.declineCallJson(String(callId || '')), { ok: false, error: 'Bridge error' }));
                },
                endCall: function (callId) {
                  return Promise.resolve(parseSafe(raw.endCallJson(String(callId || '')), { ok: false, error: 'Bridge error' }));
                },
                handoffToUser: function (callId) {
                  return Promise.resolve(parseSafe(raw.handoffToUserJson(String(callId || '')), { ok: false, error: 'Bridge error' }));
                },
                requestPermission: function (androidConstant) {
                  var id = 'perm-' + (++seq);
                  return new Promise(function (resolve) {
                    pending[id] = resolve;
                    raw.requestPermissionAsync(id, String(androidConstant || ''));
                  });
                },
                requestRole: function (roleType) {
                  var id = 'role-' + (++seq);
                  return new Promise(function (resolve) {
                    pending[id] = resolve;
                    raw.requestRoleAsync(id, String(roleType || ''));
                  });
                },
                openAppSettings: function () {
                  raw.openAppSettings();
                },
                subscribeIncomingCall: function (handler) {
                  if (typeof handler === 'function') incomingListeners.add(handler);
                  return function () { incomingListeners.delete(handler); };
                },
                subscribeCallEnded: function (handler) {
                  if (typeof handler === 'function') endedListeners.add(handler);
                  return function () { endedListeners.delete(handler); };
                }
              };
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }
}

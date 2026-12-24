package com.maxai.callassistant

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Validates that MAX AI only loads permanent HTTPS production URLs inside the
 * native bridge WebView (blocking localhost, cleartext HTTP, and temporary
 * Google AI Studio preview URLs that return HTTP auth/session errors).
 */
private object AppUrlValidator {
    private val blockedExactHosts = setOf(
        "localhost",
        "127.0.0.1",
        "10.0.2.2",
        "0.0.0.0",
        "::1",
        "[::1]",
    )
    private val aiStudioPreviewPattern = Regex("^ais-(dev|pre)-[a-z0-9-]+\\..*run\\.app$")

    data class Result(val validUrl: String?, val errorMessage: String?)

    fun validate(raw: String): Result {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) {
            return Result(null, "No production HTTPS URL is configured yet.")
        }
        if (!trimmed.startsWith("https://")) {
            return Result(null, "URL must start with https:// (HTTP is disabled for security).")
        }
        if (trimmed.contains('"') || trimmed.contains('\\') || trimmed.any { it.isWhitespace() }) {
            return Result(null, "URL must not contain quotes, backslashes, or spaces.")
        }
        val uri = Uri.parse(trimmed)
        if (!uri.encodedUserInfo.isNullOrEmpty()) {
            return Result(null, "URL must not contain embedded credentials.")
        }
        val host = uri.host?.lowercase()?.trim().orEmpty()
        if (host.isEmpty()) {
            return Result(null, "URL must include a valid domain name.")
        }
        if (host in blockedExactHosts || host.endsWith(".local")) {
            return Result(null, "Localhost and loopback addresses ($host) are not allowed.")
        }
        if (aiStudioPreviewPattern.matches(host)) {
            return Result(
                null,
                "Temporary Google AI Studio preview URLs ($host) cannot run inside a standalone Android WebView and return ERR_HTTP_RESPONSE_CODE_FAILURE. Enter your permanent deployed HTTPS production URL instead.",
            )
        }
        return Result(trimmed, null)
    }
}

/**
 * Android host Activity wrapping MAX AI inside a hardened HTTPS-only WebView,
 * presenting a clear offline/error fallback screen when the server is unreachable
 * or returns an HTTP error, and injecting window.MAXCallAssistantBridge connected
 * to CallStateRegistry, MaxInCallService, and MaxCallScreeningService.
 */
class MainActivity : AppCompatActivity(), CallStateRegistry.Listener {
    companion object {
        const val EXTRA_OPEN_CALL_PERMISSION = "extra_open_call_permission"
        private const val RAW_BRIDGE_NAME = "MAXNativeBridgeRaw"
        private const val PREFS_NAME = "max_ai_host_config"
        private const val KEY_DEBUG_OVERRIDE_URL = "debug_override_url"
        private const val KEY_DEBUG_OVERRIDE_BUILD_URL = "debug_override_build_url"
    }

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var loadingBar: ProgressBar
    private lateinit var errorContainer: ScrollView
    private lateinit var errorTitleView: TextView
    private lateinit var errorMessageView: TextView
    private lateinit var errorUrlView: TextView
    private lateinit var retryButton: Button
    private lateinit var openBrowserButton: Button
    private var debugUrlInput: EditText? = null
    private var debugUrlFeedbackView: TextView? = null
    private var debugResetButton: Button? = null

    private var currentAppUrl: String = ""
    private var allowedHost: String = ""
    private var mainFrameErrorShown: Boolean = false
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

        buildHostLayout()
        configureWebView()
        registerBackHandler()

        CallStateRegistry.addListener(this)
        resolveAndLoadStartupUrl()
    }

    private fun buildHostLayout() {
        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#070B1A"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#070B1A"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }
        rootContainer.addView(webView)

        loadingBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                dp(4),
                Gravity.TOP,
            )
        }
        rootContainer.addView(loadingBar)

        errorContainer = buildErrorOverlay()
        rootContainer.addView(errorContainer)

        setContentView(rootContainer)
    }

    private fun buildErrorOverlay(): ScrollView {
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            setBackgroundColor(Color.parseColor("#070B1A"))
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }

        val outer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(24), dp(32), dp(24), dp(32))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
            )
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(24), dp(22), dp(24))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#0F172A"))
                cornerRadius = dp(18).toFloat()
                setStroke(dp(1), Color.parseColor("#334155"))
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            )
        }

        val brandBadge = TextView(this).apply {
            text = "MAX AI"
            setTextColor(Color.parseColor("#22D3EE"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.DEFAULT_BOLD
            letterSpacing = 0.14f
        }
        card.addView(brandBadge)

        errorTitleView = TextView(this).apply {
            setTextColor(Color.parseColor("#F8FAFC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, dp(8), 0, dp(10))
        }
        card.addView(errorTitleView)

        errorMessageView = TextView(this).apply {
            setTextColor(Color.parseColor("#CBD5E1"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setLineSpacing(dp(3).toFloat(), 1f)
        }
        card.addView(errorMessageView)

        errorUrlView = TextView(this).apply {
            setTextColor(Color.parseColor("#94A3B8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.MONOSPACE
            setPadding(dp(12), dp(10), dp(12), dp(10))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#020617"))
                cornerRadius = dp(10).toFloat()
                setStroke(dp(1), Color.parseColor("#1E293B"))
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                topMargin = dp(14)
            }
            visibility = View.GONE
        }
        card.addView(errorUrlView)

        retryButton = Button(this).apply {
            text = "Retry Connection"
            isAllCaps = false
            setTextColor(Color.parseColor("#020617"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            typeface = Typeface.DEFAULT_BOLD
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#22D3EE"))
                cornerRadius = dp(12).toFloat()
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(48),
            ).apply {
                topMargin = dp(18)
            }
            setOnClickListener {
                if (currentAppUrl.isNotEmpty()) {
                    loadTrustedUrl(currentAppUrl)
                } else {
                    resolveAndLoadStartupUrl()
                }
            }
        }
        card.addView(retryButton)

        openBrowserButton = Button(this).apply {
            text = "Open in Browser"
            isAllCaps = false
            setTextColor(Color.parseColor("#E2E8F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#1E293B"))
                cornerRadius = dp(12).toFloat()
                setStroke(dp(1), Color.parseColor("#334155"))
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(46),
            ).apply {
                topMargin = dp(10)
            }
            visibility = View.GONE
            setOnClickListener {
                if (currentAppUrl.startsWith("https://")) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(currentAppUrl)))
                    } catch (_: ActivityNotFoundException) {
                        // Ignore safely if no browser activity exists
                    }
                }
            }
        }
        card.addView(openBrowserButton)

        // Debug-only URL setup panel so mobile-only testers can paste a newly deployed
        // HTTPS production URL without rebuilding; release builds stay strictly pinned
        // to BuildConfig.MAX_APP_URL.
        if (BuildConfig.DEBUG) {
            val divider = View(this).apply {
                setBackgroundColor(Color.parseColor("#1E293B"))
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    dp(1),
                ).apply {
                    topMargin = dp(20)
                    bottomMargin = dp(16)
                }
            }
            card.addView(divider)

            val setupLabel = TextView(this).apply {
                text = "Production HTTPS URL (Debug Setup)"
                setTextColor(Color.parseColor("#E2E8F0"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                typeface = Typeface.DEFAULT_BOLD
            }
            card.addView(setupLabel)

            val setupHint = TextView(this).apply {
                text = "Paste your deployed HTTPS MAX AI URL (not localhost or an ais-pre/ais-dev preview link)."
                setTextColor(Color.parseColor("#94A3B8"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                setPadding(0, dp(4), 0, dp(8))
            }
            card.addView(setupHint)

            val input = EditText(this).apply {
                hint = "https://your-max-ai-domain.example"
                setHintTextColor(Color.parseColor("#64748B"))
                setTextColor(Color.parseColor("#F8FAFC"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
                maxLines = 2
                setPadding(dp(12), dp(10), dp(12), dp(10))
                background = GradientDrawable().apply {
                    setColor(Color.parseColor("#020617"))
                    cornerRadius = dp(10).toFloat()
                    setStroke(dp(1), Color.parseColor("#334155"))
                }
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                )
            }
            debugUrlInput = input
            card.addView(input)

            val feedback = TextView(this).apply {
                setTextColor(Color.parseColor("#FCA5A5"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                setPadding(0, dp(6), 0, 0)
                visibility = View.GONE
            }
            debugUrlFeedbackView = feedback
            card.addView(feedback)

            val saveBtn = Button(this).apply {
                text = "Save & Connect"
                isAllCaps = false
                setTextColor(Color.parseColor("#F8FAFC"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                typeface = Typeface.DEFAULT_BOLD
                background = GradientDrawable().apply {
                    setColor(Color.parseColor("#4F46E5"))
                    cornerRadius = dp(12).toFloat()
                }
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    dp(46),
                ).apply {
                    topMargin = dp(10)
                }
                setOnClickListener {
                    val candidate = input.text?.toString().orEmpty()
                    val validation = AppUrlValidator.validate(candidate)
                    if (validation.validUrl == null) {
                        feedback.text = validation.errorMessage ?: "Invalid HTTPS URL."
                        feedback.visibility = View.VISIBLE
                    } else {
                        feedback.visibility = View.GONE
                        saveDebugOverrideUrl(validation.validUrl)
                        loadTrustedUrl(validation.validUrl)
                    }
                }
            }
            card.addView(saveBtn)

            val resetBtn = Button(this).apply {
                text = "Reset to Build URL"
                isAllCaps = false
                setTextColor(Color.parseColor("#94A3B8"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                setBackgroundColor(Color.TRANSPARENT)
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    dp(40),
                ).apply {
                    topMargin = dp(4)
                }
                visibility = View.GONE
                setOnClickListener {
                    clearDebugOverrideUrl()
                    feedback.visibility = View.GONE
                    resolveAndLoadStartupUrl()
                }
            }
            debugResetButton = resetBtn
            card.addView(resetBtn)
        }

        outer.addView(card)
        scroll.addView(outer)
        return scroll
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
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
                if (
                    allowedHost.isNotEmpty() &&
                    reqHost.equals(allowedHost, ignoreCase = true) &&
                    request.origin?.scheme == "https"
                ) {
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
                if (
                    allowedHost.isNotEmpty() &&
                    scheme == "https" &&
                    host.equals(allowedHost, ignoreCase = true)
                ) {
                    return false
                }
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                } catch (_: ActivityNotFoundException) {
                    // Ignore unsupported URI schemes safely
                }
                return true
            }

            override fun onPageStarted(
                view: WebView,
                url: String?,
                favicon: android.graphics.Bitmap?,
            ) {
                super.onPageStarted(view, url, favicon)
                if (url.isNullOrEmpty() || url == "about:blank") return
                val uri = Uri.parse(url)
                if (uri.scheme == "https" && uri.host.equals(allowedHost, ignoreCase = true)) {
                    mainFrameErrorShown = false
                    loadingBar.visibility = View.VISIBLE
                }
            }

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: WebResourceError,
            ) {
                super.onReceivedError(view, request, error)
                if (!request.isForMainFrame) return

                val desc = error.description?.toString().orEmpty().ifBlank { "Connection failed" }
                val offline = !isNetworkAvailable()
                val title = if (offline) {
                    "No Internet Connection"
                } else {
                    "Unable to Reach MAX AI"
                }
                val message = if (offline) {
                    "Your phone appears to be offline. Check Wi-Fi or mobile data, then tap Retry Connection."
                } else {
                    "The server could not be reached ($desc). Make sure the deployed HTTPS production server is online and publicly accessible, then try again."
                }
                showErrorScreen(title, message, request.url?.toString() ?: currentAppUrl)
            }

            override fun onReceivedHttpError(
                view: WebView,
                request: WebResourceRequest,
                errorResponse: WebResourceResponse,
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (!request.isForMainFrame) return
                val statusCode = errorResponse.statusCode
                if (statusCode < 400) return

                val title = "Server Unavailable (HTTP $statusCode)"
                val message = when (statusCode) {
                    401, 403 ->
                        "The server rejected this request (HTTP $statusCode — net::ERR_HTTP_RESPONSE_CODE_FAILURE). This usually happens when the URL requires sign-in or is a temporary Google AI Studio preview link instead of a publicly deployed HTTPS production URL."
                    404 ->
                        "The MAX AI web app was not found at this URL (HTTP 404). Verify that the deployed HTTPS production URL is correct."
                    in 500..599 ->
                        "The MAX AI server returned a temporary error (HTTP $statusCode). Wait a moment and tap Retry Connection."
                    else ->
                        "The server returned an HTTP error ($statusCode — net::ERR_HTTP_RESPONSE_CODE_FAILURE). Verify that your deployed HTTPS production URL is accessible."
                }
                showErrorScreen(title, message, request.url?.toString() ?: currentAppUrl)
            }

            override fun onReceivedSslError(
                view: WebView,
                handler: SslErrorHandler,
                error: SslError,
            ) {
                // Never ignore SSL errors for security
                handler.cancel()
                showErrorScreen(
                    "Secure Connection Failed",
                    "The server's HTTPS certificate could not be verified. Check your phone's date/time and make sure the URL uses a valid SSL certificate.",
                    error.url ?: currentAppUrl,
                )
            }

            override fun onPageFinished(view: WebView, url: String) {
                super.onPageFinished(view, url)
                loadingBar.visibility = View.GONE
                if (mainFrameErrorShown) return

                val pageUri = Uri.parse(url)
                if (
                    allowedHost.isNotEmpty() &&
                    pageUri.scheme == "https" &&
                    pageUri.host.equals(allowedHost, ignoreCase = true)
                ) {
                    errorContainer.visibility = View.GONE
                    webView.visibility = View.VISIBLE
                    injectMaxCallAssistantBridge()
                }
            }
        }
    }

    private fun registerBackHandler() {
        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (errorContainer.visibility != View.VISIBLE && webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            },
        )
    }

    private fun resolveAndLoadStartupUrl() {
        val buildUrl = BuildConfig.MAX_APP_URL.trim()
        val candidateUrl = if (BuildConfig.DEBUG) {
            val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val savedOverride = prefs.getString(KEY_DEBUG_OVERRIDE_URL, null)?.trim().orEmpty()
            val savedBuildUrl = prefs.getString(KEY_DEBUG_OVERRIDE_BUILD_URL, null)?.trim().orEmpty()
            val buildChanged = buildUrl.isNotEmpty() && buildUrl != savedBuildUrl
            if (savedOverride.isNotEmpty() && !buildChanged) {
                savedOverride
            } else {
                buildUrl
            }
        } else {
            buildUrl
        }

        val validation = AppUrlValidator.validate(candidateUrl)
        if (validation.validUrl == null) {
            currentAppUrl = ""
            allowedHost = ""
            val title = if (candidateUrl.isEmpty()) {
                "Production URL Not Configured"
            } else {
                "Invalid Startup URL"
            }
            val message = if (BuildConfig.DEBUG) {
                (validation.errorMessage ?: "Please configure a valid HTTPS production URL.") +
                    "\n\nEnter your deployed HTTPS MAX AI URL below, or rebuild the APK with your production URL in GitHub Actions."
            } else {
                (validation.errorMessage ?: "This release build has no valid production HTTPS URL.") +
                    "\n\nRebuild the release APK with a permanent MAX_APP_URL."
            }
            showErrorScreen(title, message, candidateUrl)
            return
        }

        loadTrustedUrl(validation.validUrl)
    }

    private fun loadTrustedUrl(validUrl: String) {
        currentAppUrl = validUrl
        allowedHost = Uri.parse(validUrl).host.orEmpty()
        mainFrameErrorShown = false
        debugUrlInput?.setText(validUrl)
        updateDebugResetVisibility()

        if (!isNetworkAvailable()) {
            showErrorScreen(
                "No Internet Connection",
                "Your phone appears to be offline. Connect to Wi-Fi or mobile data, then tap Retry Connection.",
                validUrl,
            )
            return
        }

        errorContainer.visibility = View.GONE
        webView.visibility = View.VISIBLE
        loadingBar.visibility = View.VISIBLE
        webView.loadUrl(validUrl)
    }

    private fun showErrorScreen(title: String, message: String, urlToDisplay: String?) {
        mainFrameErrorShown = true
        runOnUiThread {
            if (isFinishing || isDestroyed) return@runOnUiThread
            loadingBar.visibility = View.GONE
            webView.stopLoading()
            webView.visibility = View.GONE

            errorTitleView.text = title
            errorMessageView.text = message

            val trimmedUrl = urlToDisplay?.trim().orEmpty()
            if (trimmedUrl.isNotEmpty() && trimmedUrl != "about:blank") {
                errorUrlView.text = trimmedUrl
                errorUrlView.visibility = View.VISIBLE
            } else {
                errorUrlView.visibility = View.GONE
            }

            retryButton.visibility = if (currentAppUrl.isNotEmpty()) View.VISIBLE else View.GONE
            openBrowserButton.visibility =
                if (currentAppUrl.startsWith("https://")) View.VISIBLE else View.GONE

            debugUrlInput?.let { input ->
                if (input.text.isNullOrBlank() && currentAppUrl.isNotEmpty()) {
                    input.setText(currentAppUrl)
                }
            }
            updateDebugResetVisibility()
            errorContainer.visibility = View.VISIBLE
        }
    }

    private fun isNetworkAvailable(): Boolean {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return false
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun saveDebugOverrideUrl(validUrl: String) {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_DEBUG_OVERRIDE_URL, validUrl)
            .putString(KEY_DEBUG_OVERRIDE_BUILD_URL, BuildConfig.MAX_APP_URL.trim())
            .apply()
    }

    private fun clearDebugOverrideUrl() {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_DEBUG_OVERRIDE_URL)
            .remove(KEY_DEBUG_OVERRIDE_BUILD_URL)
            .apply()
    }

    private fun updateDebugResetVisibility() {
        val resetBtn = debugResetButton ?: return
        val hasOverride = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_DEBUG_OVERRIDE_URL, null)
            .isNullOrBlank()
            .not()
        resetBtn.visibility =
            if (hasOverride && BuildConfig.MAX_APP_URL.isNotBlank()) View.VISIBLE else View.GONE
    }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        replayPendingIncomingCall()
    }

    override fun onDestroy() {
        CallStateRegistry.removeListener(this)
        webView.removeJavascriptInterface(RAW_BRIDGE_NAME)
        webView.destroy()
        super.onDestroy()
    }

    private fun replayPendingIncomingCall() {
        val pending = CallStateRegistry.getLatestPendingIncomingCall() ?: return
        onIncomingCall(pending)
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
            if (isFinishing || isDestroyed) return@runOnUiThread
            webView.evaluateJavascript(
                "window.__MAX_CALL_DISPATCH_INCOMING__ && window.__MAX_CALL_DISPATCH_INCOMING__($payload);",
                null,
            )
        }
    }

    override fun onCallEnded(callId: String) {
        val quoted = JSONObject.quote(callId)
        runOnUiThread {
            if (isFinishing || isDestroyed) return@runOnUiThread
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
                getPendingIncomingCall: function () {
                  return parseSafe(raw.getPendingIncomingCallJson(), null);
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
              try {
                window.dispatchEvent(new Event('max-call-bridge-ready'));
              } catch (e) {}
              var queued = parseSafe(raw.getPendingIncomingCallJson(), null);
              if (queued && window.__MAX_CALL_DISPATCH_INCOMING__) {
                window.__MAX_CALL_DISPATCH_INCOMING__(queued);
              }
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }
}

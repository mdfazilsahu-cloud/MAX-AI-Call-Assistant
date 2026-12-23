# Keep JavaScript bridge entrypoints intact for release builds
-keepattributes JavascriptInterface
-keepclassmembers class com.maxai.callassistant.MaxCallAssistantJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}

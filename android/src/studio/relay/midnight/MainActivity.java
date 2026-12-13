package studio.relay.midnight;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.DisplayCutout;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.Locale;

/** Single activity. All game resources are local APK assets. */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private FrameLayout container;
    private WebView game;
    private boolean handlingBack;
    private boolean showingError;

    @SuppressWarnings("deprecation")
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        container = new FrameLayout(this);
        container.setBackgroundColor(Color.rgb(8, 15, 36));
        if (Build.VERSION.SDK_INT >= 28) {
            // Keep the virtual pedals clear of landscape camera cutouts, including
            // on WebView versions that do not expose CSS safe-area-inset variables.
            WindowManager.LayoutParams params = getWindow().getAttributes();
            params.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(params);
            container.setOnApplyWindowInsetsListener((v, insets) -> {
                DisplayCutout cutout = insets.getDisplayCutout();
                if (cutout == null) v.setPadding(0, 0, 0, 0);
                else v.setPadding(cutout.getSafeInsetLeft(), cutout.getSafeInsetTop(),
                                  cutout.getSafeInsetRight(), cutout.getSafeInsetBottom());
                return insets.consumeDisplayCutout();
            });
        }
        setContentView(container);
        hideSystemBars();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        try {
            game = new WebView(this);
        } catch (RuntimeException missingWebView) {
            showError();
            return;
        }
        game.setBackgroundColor(Color.rgb(8, 15, 36));
        game.setOverScrollMode(View.OVER_SCROLL_NEVER);
        game.setHorizontalScrollBarEnabled(false);
        game.setVerticalScrollBarEnabled(false);
        game.setOnLongClickListener(v -> true);
        WebSettings settings = game.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDefaultTextEncodingName("UTF-8");
        settings.setTextZoom(100);
        settings.setSupportZoom(false);
        // The game controls Web Audio startup, music and effects from touch input.
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        game.setWebViewClient(new LocalClient(getAssets()));
        container.addView(game, FrameLayout.LayoutParams.MATCH_PARENT,
                          FrameLayout.LayoutParams.MATCH_PARENT);
        game.requestFocus();
        game.loadUrl(START);
    }

    @SuppressWarnings("deprecation")
    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.setSystemBarsBehavior(
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.systemBars());
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE |
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) hideSystemBars();
        else pauseGame();
    }

    private void pauseGame() {
        if (game != null) {
            game.evaluateJavascript("typeof window.nativePause==='function' && window.nativePause()", null);
        }
    }

    @Override protected void onPause() {
        pauseGame();
        if (game != null) game.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (game != null) game.onResume();
        hideSystemBars();
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        handleBack();
    }

    private void handleBack() {
        if (game == null) {
            finish();
            return;
        }
        if (handlingBack) return;
        handlingBack = true;
        game.evaluateJavascript("typeof window.nativeBack==='function' && window.nativeBack()===true",
            consumed -> {
                handlingBack = false;
                if (!"true".equals(consumed) && !isDestroyed()) finish();
            });
    }

    private void releaseGame() {
        if (game != null) {
            container.removeView(game);
            game.destroy();
            game = null;
        }
    }

    @Override protected void onDestroy() {
        releaseGame();
        super.onDestroy();
    }

    private void showError() {
        if (showingError || isFinishing() || isDestroyed()) return;
        showingError = true;
        new AlertDialog.Builder(this).setTitle(R.string.app_name)
            .setMessage(R.string.webview_error)
            .setPositiveButton(R.string.retry, (dialog, which) -> recreate())
            .setNegativeButton(R.string.exit_game, (dialog, which) -> finish())
            .setCancelable(false).show();
    }

    /** HTTPS origin enables module loading and persistent localStorage.
     * Requests are served from AssetManager, with no INTERNET permission. */
    private final class LocalClient extends WebViewClient {
        private final AssetManager assets;
        LocalClient(AssetManager assets) { this.assets = assets; }

        private boolean isLocal(Uri uri) {
            return "https".equals(uri.getScheme()) && HOST.equals(uri.getAuthority());
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !isLocal(request.getUrl());
        }

        @Override public WebResourceResponse shouldInterceptRequest(
                WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String path = url.getPath();
            if (isLocal(url) && "GET".equals(request.getMethod()) && path != null
                    && path.startsWith("/") && !path.contains("..") && !path.contains("\\")
                    && !path.contains("\0")) {
                String name = "/".equals(path) ? "index.html" : path.substring(1);
                try {
                    InputStream stream = assets.open(name, AssetManager.ACCESS_STREAMING);
                    String type = mime(name);
                    String charset = type.startsWith("text/") ? "UTF-8" : null;
                    return new WebResourceResponse(type, charset, 200, "OK",
                        Collections.singletonMap("Cache-Control", "no-store"), stream);
                } catch (IOException missing) {
                    // Do not let missing assets fall back to a network request.
                }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404,
                "Not Found", Collections.emptyMap(), null);
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request,
                                               WebResourceError error) {
            if (request.isForMainFrame() && game == view) showError();
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (game == view) {
                releaseGame();
                showError();
            }
            return true;
        }
    }

    private static String mime(String name) {
        switch (name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
            case "html": return "text/html";
            case "css": return "text/css";
            case "js": case "mjs": return "text/javascript";
            case "json": return "application/json";
            case "wasm": return "application/wasm";
            case "png": return "image/png";
            case "webp": return "image/webp";
            case "avif": return "image/avif";
            case "jpg": case "jpeg": return "image/jpeg";
            case "svg": return "image/svg+xml";
            case "woff2": return "font/woff2";
            case "woff": return "font/woff";
            case "ttf": return "font/ttf";
            case "otf": return "font/otf";
            case "glb": return "model/gltf-binary";
            case "gltf": return "model/gltf+json";
            case "mp3": return "audio/mpeg";
            case "ogg": return "audio/ogg";
            case "wav": return "audio/wav";
            case "txt": return "text/plain";
            default: return "application/octet-stream";
        }
    }
}

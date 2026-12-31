package com.reactnativecommunity.webview;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.util.Log;
import android.webkit.PermissionRequest;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import java.io.*;
import java.net.*;
import java.util.*;
import org.json.JSONObject;

/** Keep navigation and cookies under the actual web origin. Only intercept indexed files. */
public final class WizChessClient extends RNCWebViewClient {
    private static final String TAG = "WizChessAssets";
    private static final String HOST = "www.wizchess.fun";
    private final JSONObject index;
    private volatile JSONObject live;
    private final boolean debug;

    WizChessClient(WebView view) {
        Context context = view.getContext().getApplicationContext();
        debug = (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        JSONObject local = new JSONObject();
        try (InputStream input = context.getAssets().open("wc-index.json")) {
            local = readJson(input);
        } catch (Exception error) {
            if (debug) Log.w(TAG, "Using network assets", error);
        }
        index = local;
        new Thread(this::refreshVersions, "WizAssetVersions").start();
    }

    private static JSONObject readJson(InputStream input) throws Exception {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] data = new byte[4096];
        int n;
        while ((n = input.read(data)) != -1) {
            if (buffer.size() + n > 262144) throw new IOException("Index too large");
            buffer.write(data, 0, n);
        }
        return new JSONObject(buffer.toString("UTF-8"));
    }

    private void refreshVersions() {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL("https://" + HOST + "/wc-assets.json").openConnection();
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(4000);
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            if (conn.getResponseCode() == 200) {
                try (InputStream stream = conn.getInputStream()) { live = readJson(stream); }
            }
        } catch (Exception ignored) {
            if (debug) Log.d(TAG, "Version check unavailable");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    static boolean trusted(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && uri.getUserInfo() == null
            && (uri.getPort() == -1 || uri.getPort() == 443)
            && (HOST.equals(uri.getHost()) || "wizchess.fun".equals(uri.getHost()));
    }

    static boolean permits(WebView view, PermissionRequest request) {
        String page = view.getUrl();
        if (page == null || !trusted(Uri.parse(page)) || !trusted(request.getOrigin())
            || !request.getOrigin().getHost().equals(Uri.parse(page).getHost())) return false;
        for (String resource : request.getResources()) {
            if (!PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)
                && !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) return false;
        }
        return request.getResources().length > 0;
    }

    private static String mime(String path) {
        switch (path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
            case "glb": return "model/gltf-binary";
            case "gltf": return "model/gltf+json";
            case "wasm": return "application/wasm";
            case "ktx2": return "image/ktx2";
            case "png": return "image/png";
            case "webp": return "image/webp";
            case "hdr": return "image/vnd.radiance";
            case "mp3": return "audio/mpeg";
            case "wav": return "audio/wav";
            case "ogg": return "audio/ogg";
            case "m4a": return "audio/mp4";
            case "aac": return "audio/aac";
            case "bin": return "application/octet-stream";
            default: return null;
        }
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!trusted(uri) || request.isForMainFrame() || !"GET".equals(request.getMethod())) return null;
        String path = uri.getPath();
        if (path == null || !path.startsWith("/") || path.contains("..")) return null;
        String type = mime(path);
        if (type == null) return null;
        String key = path.substring(1);
        JSONObject meta = index.optJSONObject(key);
        JSONObject versions = live;
        String query = uri.getEncodedQuery() == null ? "" : uri.getEncodedQuery();
        String range = request.getRequestHeaders().get("Range");
        if (meta == null || !query.equals(meta.optString("query"))
            || (versions != null && !meta.optString("hash").equals(versions.optString(key)))
            || (range != null && !"bytes=0-".equals(range))) {
            if (debug) Log.d(TAG, "[NETWORK FALLBACK] " + key);
            return null;
        }
        try {
            InputStream stream = view.getContext().getAssets().open("web-assets/" + key);
            Map<String,String> headers = new HashMap<>();
            headers.put("Access-Control-Allow-Origin", "https://" + uri.getHost());
            headers.put("Cache-Control", query.isEmpty() ? "no-cache" : "public, max-age=31536000");
            if (debug) Log.d(TAG, "[LOCAL HIT] " + key);
            return new WebResourceResponse(type, null, 200, "OK", headers, stream);
        } catch (IOException error) {
            if (debug) Log.d(TAG, "[NETWORK FALLBACK] " + key);
            return null;
        }
    }
}

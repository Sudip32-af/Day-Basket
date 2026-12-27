package com.daybasket.market;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

public final class MainActivity extends Activity {
    private static final int LOCATION = 171;
    private static final int NAVY = Color.rgb(24,40,64), CREAM = Color.rgb(250,248,245);
    private WebView web;
    private FrameLayout root;
    private LinearLayout offline;
    private ProgressBar progress;
    private GeolocationPermissions.Callback pendingLocation;
    private String pendingOrigin;
    private String lastTrusted = OriginPolicy.HOME;
    private boolean showingError;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(NAVY);
        getWindow().setNavigationBarColor(NAVY);
        root = new FrameLayout(this); root.setBackgroundColor(NAVY);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1,-1));
        progress = new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        FrameLayout.LayoutParams bar = new FrameLayout.LayoutParams(-1,dp(3),Gravity.TOP);
        root.addView(progress,bar);
        createErrorPanel();
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() { @Override public WindowInsets onApplyWindowInsets(View v,WindowInsets insets) {
                android.graphics.Insets area = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(area.left,area.top,area.right,area.bottom);
                return insets;
            }});
        }
        configureWebView();
        setContentView(root);
        root.requestApplyInsets();
        if (state == null || web.restoreState(state) == null) web.loadUrl(OriginPolicy.HOME);
    }

    private void configureWebView() {
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setDefaultTextEncodingName("UTF-8");
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(true);
        WebView.setWebContentsDebuggingEnabled(false);
        CookieManager cookies=CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request) {
                String url=request.getUrl().toString();
                if(OriginPolicy.isTrusted(url)) return false;
                if (request.isForMainFrame()&&request.hasGesture()&&OriginPolicy.isExternalHttps(url)) openExternal(url);
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,String url) {
                return !OriginPolicy.isTrusted(url);
            }
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap favicon) {
                if (!OriginPolicy.isTrusted(url)) {
                    view.stopLoading(); showError(); return;
                }
                lastTrusted=url; showingError=false;
                offline.setVisibility(View.GONE); web.setVisibility(View.VISIBLE);
                progress.setVisibility(View.VISIBLE);
            }
            @Override public void onPageFinished(WebView view,String url) {
                progress.setVisibility(View.GONE);
                CookieManager.getInstance().flush();
            }
            @Override public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error) {
                if(request.isForMainFrame()) showError();
            }
            @Override public void onReceivedHttpError(WebView view,WebResourceRequest request,WebResourceResponse errorResponse) {
                if(request.isForMainFrame()&&errorResponse.getStatusCode()>=500) showError();
            }
            @Override public void onReceivedSslError(WebView view,SslErrorHandler handler,SslError error) {
                handler.cancel();
                if(error!=null && OriginPolicy.isTrusted(error.getUrl())) showError();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view,int value) {
                if (!showingError) {
                    progress.setProgress(value);
                    progress.setVisibility(value<100?View.VISIBLE:View.GONE);
                }
            }
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
            @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback callback) {
                if (!OriginPolicy.isTrustedOrigin(origin)) {callback.invoke(origin,false,false); return;}
                if (hasLocation()) {callback.invoke(origin,true,false); return;}
                if (pendingLocation != null) {callback.invoke(origin,false,false);return;}
                pendingLocation=callback;pendingOrigin=origin;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},LOCATION);
            }
            @Override public void onGeolocationPermissionsHidePrompt() {
                pendingLocation=null;pendingOrigin=null;
            }
        });
        // Downloads and non-DayBasket destinations open in the system browser; never expose a JS bridge.
        web.setDownloadListener(new android.webkit.DownloadListener(){ @Override public void onDownloadStart(String url,String ua,String disposition,String mime,long size) {
            if (OriginPolicy.isTrusted(url) || OriginPolicy.isExternalHttps(url)) openExternal(url);
        }});
    }

    private boolean hasLocation() {
        return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED
            ||checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;
    }

    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] results) {
        super.onRequestPermissionsResult(requestCode,permissions,results);
        if(requestCode==LOCATION && pendingLocation!=null) {
            GeolocationPermissions.Callback callback=pendingLocation;
            String origin=pendingOrigin;pendingLocation=null;pendingOrigin=null;
            callback.invoke(origin,OriginPolicy.isTrustedOrigin(origin)&&hasLocation(),false);
        }
    }

    private void openExternal(String url) {
        if (!OriginPolicy.isTrusted(url) && !OriginPolicy.isExternalHttps(url)) return;
        try {startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}
        catch(ActivityNotFoundException|SecurityException e) {Toast.makeText(this,"No browser available to open this link.",Toast.LENGTH_SHORT).show();}
    }

    private void createErrorPanel() {
        offline=new LinearLayout(this);offline.setOrientation(LinearLayout.VERTICAL);
        offline.setGravity(Gravity.CENTER);offline.setPadding(dp(25),dp(20),dp(25),dp(20));offline.setBackgroundColor(CREAM);
        ImageView icon=new ImageView(this);icon.setImageResource(R.drawable.daybasket_icon);
        offline.addView(icon,new LinearLayout.LayoutParams(dp(78),dp(78)));
        TextView title=new TextView(this);title.setText("You're offline");title.setTextColor(NAVY);title.setTextSize(27);title.setGravity(Gravity.CENTER);
        title.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams tp=new LinearLayout.LayoutParams(-1,-2);tp.topMargin=dp(18);offline.addView(title,tp);
        TextView description=new TextView(this);description.setText("Check your connection and try again. DayBasket needs internet for current stock, checkout and orders.");
        description.setTextColor(Color.rgb(83,96,115));description.setGravity(Gravity.CENTER);description.setTextSize(15);
        LinearLayout.LayoutParams mp=new LinearLayout.LayoutParams(-1,-2);mp.topMargin=dp(10);offline.addView(description,mp);
        Button retry=new Button(this);retry.setText("Try again");retry.setTextColor(Color.WHITE);retry.setBackgroundTintList(android.content.res.ColorStateList.valueOf(NAVY));
        LinearLayout.LayoutParams bp=new LinearLayout.LayoutParams(-1,dp(52));bp.topMargin=dp(20);offline.addView(retry,bp);
        retry.setOnClickListener(new View.OnClickListener(){@Override public void onClick(View v){showingError=false;offline.setVisibility(View.GONE);web.setVisibility(View.VISIBLE);progress.setVisibility(View.VISIBLE);web.loadUrl(OriginPolicy.isTrusted(lastTrusted)?lastTrusted:OriginPolicy.HOME);}});
        offline.setVisibility(View.GONE);root.addView(offline,new FrameLayout.LayoutParams(-1,-1));
    }

    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private void showError(){showingError=true;progress.setVisibility(View.GONE);web.setVisibility(View.INVISIBLE);offline.setVisibility(View.VISIBLE);}

    @Override public void onBackPressed(){
        if(showingError){showingError=false;offline.setVisibility(View.GONE);web.setVisibility(View.VISIBLE);web.loadUrl(OriginPolicy.HOME);}
        else if(web.canGoBack())web.goBack();else super.onBackPressed();
    }
    @Override protected void onSaveInstanceState(Bundle state){web.saveState(state);super.onSaveInstanceState(state);}
    @Override protected void onPause(){CookieManager.getInstance().flush();super.onPause();}
    @Override protected void onDestroy(){
        if(pendingLocation!=null){pendingLocation.invoke(pendingOrigin,false,false);pendingLocation=null;pendingOrigin=null;}
        if(web!=null){web.stopLoading();((ViewGroup)web.getParent()).removeView(web);web.destroy();}
        super.onDestroy();
    }
}

package cn.toside.music.mobile;

import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;

import com.reactnativenavigation.NavigationActivity;

import cn.toside.music.mobile.utils.UtilsModule;

public class MainActivity extends NavigationActivity {
  private static final long SPLASH_TIMEOUT_MS = 8000;
  private View lxSplashOverlay;
  private final Handler lxSplashHandler = new Handler(Looper.getMainLooper());
  private final Runnable lxSplashTimeout = new Runnable() {
    @Override
    public void run() {
      hideSplashOverlay();
    }
  };

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    UtilsModule.handleShortcutIntent(getIntent());
    showSplashOverlay();
  }

  @Override
  public void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    UtilsModule.handleShortcutIntent(intent);
  }

  private void showSplashOverlay() {
    if (lxSplashOverlay != null) return;
    View overlay = LayoutInflater.from(this).inflate(R.layout.launch_screen, null, false);
    overlay.setClickable(true);
    overlay.setFocusable(true);
    addContentView(overlay, new ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT
    ));
    lxSplashOverlay = overlay;
    lxSplashHandler.removeCallbacks(lxSplashTimeout);
    lxSplashHandler.postDelayed(lxSplashTimeout, SPLASH_TIMEOUT_MS);
  }

  public void hideSplashOverlay() {
    lxSplashHandler.removeCallbacks(lxSplashTimeout);
    View overlay = lxSplashOverlay;
    if (overlay == null) return;
    lxSplashOverlay = null;
    ViewParent parent = overlay.getParent();
    if (parent instanceof ViewGroup) {
      ((ViewGroup) parent).removeView(overlay);
    }
  }
}

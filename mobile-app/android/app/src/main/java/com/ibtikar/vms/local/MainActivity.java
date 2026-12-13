package com.ibtikar.vms.local;

import android.os.Bundle;
import android.os.Build;
import android.animation.ValueAnimator;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.LayerDrawable;
import android.view.View;
import android.view.Gravity;
import android.view.animation.DecelerateInterpolator;
import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private ValueAnimator keyboardAnimator;
    private boolean keyboardVisible;
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Install the green launch theme before edge-to-edge creates window decor.
        androidx.core.splashscreen.SplashScreen.installSplashScreen(this);
        EdgeToEdge.enable(this);
        registerPlugin(PhoneNotificationsPlugin.class);
        super.onCreate(savedInstanceState);
        View content = findViewById(android.R.id.content);
        // Keep the status area green; the bottom safe area matches the page.
        LayerDrawable surface = new LayerDrawable(new Drawable[] {
            new ColorDrawable(Color.rgb(246, 247, 242)),
            new ColorDrawable(Color.rgb(16, 60, 52))
        });
        surface.setLayerGravity(1, Gravity.TOP);
        surface.setLayerHeight(1, 0);
        content.setBackground(surface);
        if (Build.VERSION.SDK_INT < 35) getWindow().setNavigationBarColor(
            Build.VERSION.SDK_INT >= 26 ? Color.rgb(246, 247, 242) : Color.rgb(36, 36, 36)
        );
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView()).setAppearanceLightNavigationBars(true);
        // One inset owner. Capacitor's SystemBars resizing is disabled, and the
        // Keyboard plugin keeps its event listener on content without resizing it.
        View viewport = (View) getBridge().getWebView().getParent();
        ViewCompat.setOnApplyWindowInsetsListener(viewport, (view, windowInsets) -> {
            Insets bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            surface.setLayerHeight(1, bars.top);
            Insets keyboard = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            boolean visible = windowInsets.isVisible(WindowInsetsCompat.Type.ime());
            int bottom = Math.max(bars.bottom, keyboard.bottom);
            boolean changed = visible != keyboardVisible;
            keyboardVisible = visible;
            if (changed) {
                if (keyboardAnimator != null) keyboardAnimator.cancel();
                int from = view.getPaddingBottom();
                view.setPadding(bars.left, bars.top, bars.right, from);
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ValueAnimator.areAnimatorsEnabled()) {
                    keyboardAnimator = ValueAnimator.ofInt(from, bottom);
                    keyboardAnimator.setDuration(180);
                    keyboardAnimator.setInterpolator(new DecelerateInterpolator());
                    keyboardAnimator.addUpdateListener(animation -> view.setPadding(bars.left, bars.top, bars.right, (int) animation.getAnimatedValue()));
                    keyboardAnimator.start();
                } else view.setPadding(bars.left, bars.top, bars.right, bottom);
            } else if (keyboardAnimator == null || !keyboardAnimator.isRunning()) {
                view.setPadding(bars.left, bars.top, bars.right, bottom);
            }
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(viewport);
    }

    @Override
    public void onDestroy() {
        if (keyboardAnimator != null) keyboardAnimator.cancel();
        super.onDestroy();
    }
}

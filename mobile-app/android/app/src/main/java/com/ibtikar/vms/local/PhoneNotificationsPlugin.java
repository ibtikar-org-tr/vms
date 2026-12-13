package com.ibtikar.vms.local;

import android.Manifest;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PhoneNotifications")
public class PhoneNotificationsPlugin extends Plugin {
    @PluginMethod
    public void scheduleTest(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            call.reject("Notification permission is required");
            return;
        }
        // This short, local diagnostic is deliberately independent of WebView timers.
        // Production background delivery uses the FCM/APNs notification payload.
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("ibtikar-local://app/operations/notifications"), getContext(), MainActivity.class);
            PendingIntent tap = PendingIntent.getActivity(getContext(), 701, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            android.app.Notification notification = new NotificationCompat.Builder(getContext(), "ibtikar-messages-v1")
                .setSmallIcon(R.drawable.ic_stat_ibtikar)
                .setContentTitle("إشعار ابتكار التجريبي")
                .setContentText("هذا إشعار حقيقي من نظام الهاتف مع الصوت والاهتزاز.")
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setAutoCancel(true)
                .setContentIntent(tap)
                .build();
            NotificationManagerCompat.from(getContext()).notify(701, notification);
        }, 5000);
        call.resolve();
    }
}

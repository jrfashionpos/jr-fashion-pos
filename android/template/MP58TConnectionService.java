package com.jrfashion.pos;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;

import java.io.OutputStream;
import java.util.UUID;

public class MP58TConnectionService extends Service {
    private static final String CHANNEL_ID = "jr_mp58t_connection";
    private static final int NOTIFICATION_ID = 5801;
    private static final UUID SPP_UUID =
        UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    private static BluetoothSocket socket;
    private static OutputStream output;
    private static String connectedAddress;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        startForeground(NOTIFICATION_ID, buildNotification());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Notification buildNotification() {
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .setContentTitle("JR Barcode Generator")
            .setContentText("MP 58T Bluetooth printer connection is active")
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Bluetooth Printer Connection",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Keeps the selected MP 58T printer connection available");
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.createNotificationChannel(channel);
        }
    }

    public static synchronized boolean connect(Context context, String address) throws Exception {
        if (address == null || address.trim().isEmpty()) {
            throw new IllegalArgumentException("Bluetooth MAC address required");
        }
        String target = address.trim();
        if (socket != null && socket.isConnected()
            && output != null && target.equalsIgnoreCase(connectedAddress)) {
            return true;
        }
        closeConnection();

        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            throw new IllegalStateException("ফোনের Bluetooth চালু করুন।");
        }

        BluetoothDevice device = adapter.getRemoteDevice(target);
        try { adapter.cancelDiscovery(); } catch (Exception ignored) {}

        Exception lastError = null;
        try {
            socket = device.createRfcommSocketToServiceRecord(SPP_UUID);
            socket.connect();
        } catch (Exception secureError) {
            lastError = secureError;
            closeConnection();
            try {
                socket = device.createInsecureRfcommSocketToServiceRecord(SPP_UUID);
                socket.connect();
            } catch (Exception insecureError) {
                lastError = insecureError;
                closeConnection();
            }
        }

        if (socket == null || !socket.isConnected()) {
            throw new Exception("MP58T RFCOMM/SPP socket connection failed", lastError);
        }
        output = socket.getOutputStream();
        connectedAddress = target;
        return true;
    }

    public static synchronized boolean isConnected(String address) {
        boolean live = socket != null && socket.isConnected() && output != null;
        if (!live) {
            closeConnection();
            return false;
        }
        return address == null || address.trim().isEmpty()
            || address.equalsIgnoreCase(connectedAddress);
    }

    public static synchronized int write(String address, byte[] bytes) throws Exception {
        if (bytes == null || bytes.length == 0) {
            throw new IllegalArgumentException("Print data is empty");
        }
        if (!isConnected(address)) {
            throw new IllegalStateException("Bluetooth socket is not connected");
        }
        // Keep the entire frame atomic: do not allow two print jobs to interleave.
        synchronized (MP58TConnectionService.class) {
            if (socket == null || !socket.isConnected() || output == null) {
                throw new IllegalStateException("Bluetooth socket disconnected before write");
            }
            output.write(bytes, 0, bytes.length);
            output.flush();
            if (socket == null || !socket.isConnected()) {
                throw new IllegalStateException("Bluetooth socket dropped during print write");
            }
        }
        return bytes.length;
    }

    public static synchronized String getConnectedAddress() {
        return connectedAddress == null ? "" : connectedAddress;
    }

    public static synchronized void closeConnection() {
        try { if (output != null) output.close(); } catch (Exception ignored) {}
        try { if (socket != null) socket.close(); } catch (Exception ignored) {}
        output = null;
        socket = null;
        connectedAddress = null;
    }

    @Override
    public void onDestroy() {
        // Explicit disconnect closes the socket before stopping this service.
        super.onDestroy();
    }
}

package com.jrfashion.posv2;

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
import java.lang.reflect.Method;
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
            .setContentTitle("JR Fashion POS")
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

    private static BluetoothSocket openSocket(BluetoothDevice device, int mode) throws Exception {
        if (mode == 0) return device.createRfcommSocketToServiceRecord(SPP_UUID);
        if (mode == 1) return device.createInsecureRfcommSocketToServiceRecord(SPP_UUID);
        // Fallback used by many cheap Chinese thermal/label printers: raw RFCOMM channel 1.
        Method m = device.getClass().getMethod("createRfcommSocket", int.class);
        return (BluetoothSocket) m.invoke(device, 1);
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
        if (device.getBondState() != BluetoothDevice.BOND_BONDED) {
            throw new IllegalStateException("প্রিন্টার Pair করা নেই। Android Bluetooth Settings থেকে আগে Pair করুন।");
        }
        try { adapter.cancelDiscovery(); } catch (Exception ignored) {}

        StringBuilder errors = new StringBuilder();
        String[] names = { "secure", "insecure", "channel1" };
        BluetoothSocket connectedSocket = null;
        for (int attempt = 0; attempt < 2 && connectedSocket == null; attempt++) {
            for (int mode = 0; mode < names.length && connectedSocket == null; mode++) {
                BluetoothSocket candidate = null;
                try {
                    candidate = openSocket(device, mode);
                    candidate.connect();
                    connectedSocket = candidate;
                } catch (Exception e) {
                    try { if (candidate != null) candidate.close(); } catch (Exception ignored) {}
                    if (attempt == 1) {
                        errors.append(names[mode]).append(": ").append(e.getMessage()).append("; ");
                    }
                    try { Thread.sleep(300); } catch (InterruptedException ignored) {}
                }
            }
        }

        if (connectedSocket == null) {
            throw new Exception("প্রিন্টার চালু আছে কি না এবং অন্য কোনো ফোন/অ্যাপ connect করে রেখেছে কি না দেখুন। [" + errors + "]");
        }
        socket = connectedSocket;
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
            int offset = 0;
            while (offset < bytes.length) {
                int n = Math.min(512, bytes.length - offset);
                output.write(bytes, offset, n);
                output.flush();
                offset += n;
                if (offset < bytes.length) {
                    try { Thread.sleep(20); } catch (InterruptedException ignored) {}
                }
            }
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

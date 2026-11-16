package com.jrfashion.posv2;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Base64;

import java.io.IOException;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "MP58TPrinter",
    permissions = {
        @Permission(alias = "btConnect", strings = { Manifest.permission.BLUETOOTH_CONNECT })
    }
)
public class MP58TPrinterPlugin extends Plugin {

    private void ensurePermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            && getContext().checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)
                != PackageManager.PERMISSION_GRANTED) {
            throw new SecurityException("BLUETOOTH_CONNECT permission denied");
        }
    }

    private boolean hasBtConnect() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S
            || getContext().checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)
                == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void requestBluetoothPermission(PluginCall call) {
        if (hasBtConnect()) {
            JSObject r = new JSObject();
            r.put("granted", true);
            call.resolve(r);
            return;
        }
        requestPermissionForAlias("btConnect", call, "btPermissionCallback");
    }

    @PermissionCallback
    private void btPermissionCallback(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", hasBtConnect());
        call.resolve(r);
    }

    @PluginMethod
    public void list(PluginCall call) {
        try {
            ensurePermission();
            BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
            if (adapter == null || !adapter.isEnabled()) {
                call.reject("ফোনের Bluetooth চালু করুন।", "bluetooth_off");
                return;
            }
            JSArray devices = new JSArray();
            for (BluetoothDevice d : adapter.getBondedDevices()) {
                JSObject o = new JSObject();
                String name = d.getName();
                o.put("name", name == null ? "Unknown" : name);
                o.put("address", d.getAddress());
                devices.put(o);
            }
            JSObject r = new JSObject();
            r.put("devices", devices);
            call.resolve(r);
        } catch (SecurityException e) {
            fail(call, "permission_denied", "Bluetooth permission denied", e);
        }
    }

    private void startConnectionService() {
        Intent intent = new Intent(getContext(), MP58TConnectionService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getContext().startForegroundService(intent);
        } else {
            getContext().startService(intent);
        }
    }

    private void stopConnectionService() {
        getContext().stopService(
            new Intent(getContext(), MP58TConnectionService.class)
        );
    }

    private void fail(PluginCall call, String code, String message, Exception error) {
        JSObject data = new JSObject();
        data.put("code", code);
        data.put("message", message + (
            error != null && error.getMessage() != null
                ? ": " + error.getMessage() : ""
        ));
        call.reject(message, code, error, data);
    }

    @PluginMethod
    public synchronized void connect(PluginCall call) {
        String address = call.getString("address", "").trim();
        if (address.isEmpty()) {
            call.reject("Bluetooth MAC address required", "invalid_address");
            return;
        }
        try {
            ensurePermission();
            startConnectionService();
            MP58TConnectionService.connect(getContext(), address);

            JSObject result = new JSObject();
            result.put("connected", true);
            result.put("persistent", true);
            result.put("address", MP58TConnectionService.getConnectedAddress());
            result.put("mode", "MP58T_FOREGROUND_SPP");
            call.resolve(result);
        } catch (SecurityException e) {
            MP58TConnectionService.closeConnection();
            stopConnectionService();
            fail(call, "permission_denied", "Bluetooth permission denied", e);
        } catch (Exception e) {
            MP58TConnectionService.closeConnection();
            stopConnectionService();
            fail(call, "connect_failed", "MP58T Bluetooth connection failed", e);
        }
    }

    @PluginMethod
    public synchronized void isConnected(PluginCall call) {
        String address = call.getString("address", "").trim();
        boolean connected = MP58TConnectionService.isConnected(address);

        JSObject result = new JSObject();
        result.put("connected", connected);
        result.put("address", MP58TConnectionService.getConnectedAddress());
        result.put("mode", "MP58T_FOREGROUND_SPP");
        call.resolve(result);
    }

    @PluginMethod
    public synchronized void print(PluginCall call) {
        String address = call.getString("address", "").trim();
        String encoded = call.getString("data", "");
        if (address.isEmpty() || encoded.isEmpty()) {
            call.reject("Bluetooth address and print data are required", "invalid_data");
            return;
        }

        try {
            ensurePermission();
            byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
            if (bytes.length == 0) {
                throw new IllegalArgumentException("Print data is empty");
            }

            if (!MP58TConnectionService.isConnected(address)) {
                startConnectionService();
                MP58TConnectionService.connect(getContext(), address);
            }

            int written;
            try {
                written = MP58TConnectionService.write(address, bytes);
            } catch (IOException staleSocket) {
                // Socket looked alive but the printer had gone away: reconnect once and retry.
                MP58TConnectionService.closeConnection();
                startConnectionService();
                MP58TConnectionService.connect(getContext(), address);
                written = MP58TConnectionService.write(address, bytes);
            }
            JSObject result = new JSObject();
            result.put("success", written == bytes.length);
            result.put("connected", MP58TConnectionService.isConnected(address));
            result.put("bytes", bytes.length);
            result.put("bytesWritten", written);
            result.put("flushCompleted", true);
            result.put("socketConnectedAfterWrite", MP58TConnectionService.isConnected(address));
            result.put("printerAcknowledged", false);
            result.put("address", MP58TConnectionService.getConnectedAddress());
            result.put("mode", "MP58T_ESC_POS_RAW_SPP");
            call.resolve(result);
        } catch (SecurityException e) {
            MP58TConnectionService.closeConnection();
            stopConnectionService();
            fail(call, "permission_denied", "Bluetooth permission denied", e);
        } catch (Exception e) {
            MP58TConnectionService.closeConnection();
            stopConnectionService();
            fail(call, "write_failed", "MP58T ESC/POS print/write failed", e);
        }
    }

    @PluginMethod
    public synchronized void disconnect(PluginCall call) {
        MP58TConnectionService.closeConnection();
        stopConnectionService();
        JSObject result = new JSObject();
        result.put("disconnected", true);
        result.put("connected", false);
        call.resolve(result);
    }
}

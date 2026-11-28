package com.jrfashion.pos;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Opens Android's print screen for the current page (also gives "Save as PDF"). WebView has no window.print(). */
@CapacitorPlugin(name = "PagePrint")
public class PagePrintPlugin extends Plugin {

    @PluginMethod
    public void print(final PluginCall call) {
        final String title = call.getString("title", "JR FASHION POS");
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                    PrintDocumentAdapter adapter = getBridge().getWebView().createPrintDocumentAdapter(title);
                    manager.print(title, adapter, new PrintAttributes.Builder().build());
                    JSObject result = new JSObject();
                    result.put("started", true);
                    call.resolve(result);
                } catch (Exception e) {
                    call.reject("Could not open the print screen: " + e.getMessage());
                }
            }
        });
    }
}

package PLACEHOLDER_PACKAGE;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public class AndroidFileSaver {
    private final Activity activity;
    private static final int CREATE_DOCUMENT_REQUEST = 4917;

    private String pendingJson;

    public AndroidFileSaver(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void saveFile(String fileName, String json) {
        activity.runOnUiThread(() -> {
            try {
                if (json == null || json.trim().isEmpty()) {
                    throw new IllegalArgumentException("Backup data is empty");
                }

                pendingJson = json;

                String safeName =
                        (fileName == null || fileName.trim().isEmpty())
                                ? "JR-POS-Full-Backup.json"
                                : fileName.trim();

                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/json");
                intent.putExtra(Intent.EXTRA_TITLE, safeName);

                activity.startActivityForResult(intent, CREATE_DOCUMENT_REQUEST);
            } catch (Exception e) {
                pendingJson = null;
                Toast.makeText(
                        activity,
                        "Backup Save As screen could not be opened",
                        Toast.LENGTH_LONG
                ).show();
            }
        });
    }

    public boolean handleActivityResult(
            int requestCode,
            int resultCode,
            Intent data
    ) {
        if (requestCode != CREATE_DOCUMENT_REQUEST) return false;

        if (resultCode != Activity.RESULT_OK ||
                data == null ||
                data.getData() == null) {
            pendingJson = null;
            Toast.makeText(
                    activity,
                    "Backup cancelled",
                    Toast.LENGTH_SHORT
            ).show();
            return true;
        }

        try {
            Uri uri = data.getData();
            String json = pendingJson;

            if (json == null) {
                throw new IllegalStateException("No backup data pending");
            }

            try (OutputStream out =
                         activity.getContentResolver().openOutputStream(uri)) {
                if (out == null) {
                    throw new IllegalStateException(
                            "Could not open selected destination"
                    );
                }
                out.write(json.getBytes(StandardCharsets.UTF_8));
                out.flush();
            }

            Toast.makeText(
                    activity,
                    "Backup saved successfully",
                    Toast.LENGTH_LONG
            ).show();
        } catch (Exception e) {
            Toast.makeText(
                    activity,
                    "Backup save failed",
                    Toast.LENGTH_LONG
            ).show();
        } finally {
            pendingJson = null;
        }

        return true;
    }
}

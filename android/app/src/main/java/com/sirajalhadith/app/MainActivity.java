package com.sirajalhadith.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // App-local plugins (no npm package): the app's notification settings, and the silent mode.
        registerPlugin(AppSettingsPlugin.class);
        registerPlugin(RingerModePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}

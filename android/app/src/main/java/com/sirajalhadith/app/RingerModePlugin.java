package com.sirajalhadith.app;

import android.content.Context;
import android.media.AudioManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Is the phone on its normal mode? On silent or vibrate the app plays no effects. No permission needed. */
@CapacitorPlugin(name = "RingerMode")
public class RingerModePlugin extends Plugin {

    @PluginMethod
    public void get(PluginCall call) {
        AudioManager audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        JSObject result = new JSObject();
        result.put("normal", audio == null || audio.getRingerMode() == AudioManager.RINGER_MODE_NORMAL);
        call.resolve(result);
    }
}

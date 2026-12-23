package com.maxai.callassistant

import android.Manifest
import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.telecom.TelecomManager
import androidx.core.content.ContextCompat

/**
 * Checks Android API level, telephony hardware availability, runtime permissions,
 * and Telecom roles (ROLE_DIALER / ROLE_CALL_SCREENING) without bypassing Android restrictions.
 */
object AndroidRoleAndPermissionHelper {
    val managedPermissions: List<String> = buildList {
        add(Manifest.permission.READ_PHONE_STATE)
        add(Manifest.permission.READ_CALL_LOG)
        add(Manifest.permission.ANSWER_PHONE_CALLS)
        add(Manifest.permission.RECORD_AUDIO)
        add(Manifest.permission.MODIFY_AUDIO_SETTINGS)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            add(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    fun hasTelephonyHardware(context: Context): Boolean =
        context.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)

    fun isDialerRoleHeld(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val roleManager = context.getSystemService(RoleManager::class.java)
            roleManager?.isRoleHeld(RoleManager.ROLE_DIALER) == true
        } else {
            val tm = context.getSystemService(TelecomManager::class.java)
            tm?.defaultDialerPackage == context.packageName
        }
    }

    fun isCallScreeningRoleHeld(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val roleManager = context.getSystemService(RoleManager::class.java)
            roleManager?.isRoleHeld(RoleManager.ROLE_CALL_SCREENING) == true
        } else {
            false
        }
    }

    fun getPermissionStatusMap(context: Context): Map<String, String> {
        val prefs = context.getSharedPreferences("max_perm_history", Context.MODE_PRIVATE)
        val result = mutableMapOf<String, String>()
        for (perm in managedPermissions) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                perm,
            ) == PackageManager.PERMISSION_GRANTED
            result[perm] = when {
                granted -> "granted"
                prefs.getBoolean("requested_$perm", false) -> "denied"
                else -> "not_requested"
            }
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            result[Manifest.permission.POST_NOTIFICATIONS] = "granted"
        }
        return result
    }

    fun markPermissionRequested(context: Context, permission: String) {
        context.getSharedPreferences("max_perm_history", Context.MODE_PRIVATE)
            .edit()
            .putBoolean("requested_$permission", true)
            .apply()
    }

    fun buildRoleRequestIntent(context: Context, roleType: String): Intent? {
        return when (roleType) {
            "dialer" -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val rm = context.getSystemService(RoleManager::class.java)
                    if (rm?.isRoleAvailable(RoleManager.ROLE_DIALER) == true) {
                        rm.createRequestRoleIntent(RoleManager.ROLE_DIALER)
                    } else null
                } else {
                    Intent(TelecomManager.ACTION_CHANGE_DEFAULT_DIALER).apply {
                        putExtra(
                            TelecomManager.EXTRA_CHANGE_DEFAULT_DIALER_PACKAGE_NAME,
                            context.packageName,
                        )
                    }
                }
            }
            "call_screening" -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val rm = context.getSystemService(RoleManager::class.java)
                    if (rm?.isRoleAvailable(RoleManager.ROLE_CALL_SCREENING) == true) {
                        rm.createRequestRoleIntent(RoleManager.ROLE_CALL_SCREENING)
                    } else null
                } else null
            }
            else -> null
        }
    }

    fun openAppSettings(context: Context) {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.fromParts("package", context.packageName, null)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }
}

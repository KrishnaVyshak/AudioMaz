; NSIS installer hooks (bundle.windows.nsis.installerHooks in tauri.conf.json).

; Close a running copy before files are replaced or removed.
!macro NSIS_HOOK_PREINSTALL
  nsExec::Exec 'taskkill /IM "AudioMaz.exe" /F'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec 'taskkill /IM "AudioMaz.exe" /F'
!macroend

; "Launch at sign-in" writes these values (AUTOSTART_NAME in src-tauri/src/lib.rs).
; Remove them so Windows doesn't try to start an uninstalled program.
!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "AudioMaz"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "AudioMaz"
!macroend

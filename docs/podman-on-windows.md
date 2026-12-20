# Podman on Windows

With Podman on Windows, the page opens on the laptop with `localhost`, but phones and other computers cannot reach it: Podman hands the app only to `localhost`. Windows has to pass visitors on from the address of the laptop, and the firewall has to let them in. Docker Desktop passes visitors on by itself and only needs the firewall part.

Open PowerShell as administrator and run these two lines once, with the address of your laptop instead of `192.168.0.42`:

```powershell
netsh interface portproxy add v4tov4 listenport=8080 listenaddress=192.168.0.42 connectport=8080 connectaddress=127.0.0.1
New-NetFirewallRule -DisplayName "xmas-gift-chooser" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Private
```

The firewall rule only counts in networks that Windows treats as private. `Get-NetConnectionProfile` shows the category of your Wi-Fi. If it says `Public`, change it, with the name from the line `InterfaceAlias` instead of `Wi-Fi`:

```powershell
Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private
```

Now the page opens on the laptop with its address, and on the phones too. If the router gives the laptop a new address later, run the first line again with the new address.

All of this stays in place after the party, also across restarts. While the app is stopped nobody can reach anything, so you may leave it for next year. To tidy up, remove both entries again, and set the Wi-Fi back to `Public` if you changed it:

```powershell
netsh interface portproxy delete v4tov4 listenport=8080 listenaddress=192.168.0.42
Remove-NetFirewallRule -DisplayName "xmas-gift-chooser"
Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Public
```

This was confirmed on one Windows notebook with Podman on WSL.

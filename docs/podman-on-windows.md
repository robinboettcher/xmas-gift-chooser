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

## After a restart of the laptop

Podman does not start by itself after Windows has restarted, so the app is not running. Start both again in a normal terminal:

```powershell
podman machine start
podman start xmas-gift-chooser
```

The two entries from above are still there and work again as soon as the app runs. People, photos and the running game are kept.

Is the phone still locked out? Then `netsh interface portproxy show all` shows where visitors are passed on to. The right column must say `127.0.0.1`. An address that starts with `172.` belongs to the Podman machine and changes with every restart. Remove that entry with the `delete` line below, then run the first line from above again.

## Tidying up

All of this stays in place after the party, also across restarts. While the app is stopped nobody can reach anything, so you may leave it for next year. To tidy up, remove both entries again, and set the Wi-Fi back to `Public` if you changed it:

```powershell
netsh interface portproxy delete v4tov4 listenport=8080 listenaddress=192.168.0.42
Remove-NetFirewallRule -DisplayName "xmas-gift-chooser"
Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Public
```

This was confirmed on one Windows notebook with Podman on WSL, including a restart.

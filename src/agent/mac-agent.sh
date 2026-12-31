#!/bin/sh
set -eu
cd "$(dirname "$0")"
label=org.cortex.workstation-agent
domain="gui/$(id -u)"
service="$domain/$label"
plist="$HOME/Library/LaunchAgents/$label.plist"
case "${1:-status}" in
  install)
    mkdir -p "$HOME/Library/LaunchAgents"
    node --input-type=module - "$plist" "$label" <<'JS'
import {createZstdDecompress} from 'node:zlib';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
const config=JSON.parse(readFileSync('worker.json','utf8'));
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const args=[process.execPath,join(process.cwd(),'src','worker.mjs'),join(process.cwd(),'worker.json')];
mkdirSync(config.inboxRoot||join(homedir(),'Cortex Inbox'),{recursive:true});
writeFileSync(process.argv[2],`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>Label</key><string>${process.argv[3]}</string>
<key>ProgramArguments</key><array>${args.map(a=>'<string>'+xml(a)+'</string>').join('')}</array>
<key>RunAtLoad</key><${config.startAtLogin===false?'false':'true'}/></dict></plist>`,{mode:0o600});
JS
    launchctl bootout "$service" 2>/dev/null || true
    launchctl bootstrap "$domain" "$plist"
    launchctl kickstart "$service"
    ;;
  start) launchctl kickstart "$service" ;;
  stop) launchctl kill SIGTERM "$service" ;;
  status) launchctl print "$service" ;;
  uninstall)
    launchctl bootout "$service" 2>/dev/null || true
    rm -f "$plist"
    ;;
  *) echo 'Usage: sh mac-agent.sh install|status|start|stop|uninstall' >&2; exit 2 ;;
esac

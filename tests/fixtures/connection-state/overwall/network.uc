import * as store from 'overwall.store';
let probes=false, fault=null, executions=0, fails=false;
function healthy() { return probes; }
function vlessFault() { return fault; }
function wanRouteAvailable() { return fault!='wan_unavailable'; }
function diagnose() { store.write('diagnostic',{address:'192.168.1.1'},true); }
function portal(reason,wireguard) { store.write('portal',{reason,wireguard:!!wireguard,address:'192.168.1.1'},true); }
function closePortal() { store.remove('portal',true); store.remove('diagnostic',true); }
function guard() {}
function stop() {}
function connect() { executions++; if (fails) die('Cannot start'); }
function controls(ok,cause,fail) { probes=ok;fault=cause;fails=fail; }
function starts() { return executions; }
function wireguardAddress() { return '10.23.1.42'; }
export { healthy, vlessFault, wanRouteAvailable, diagnose as diagnostic, portal, closePortal, guard, stop, connect, controls, starts, wireguardAddress };

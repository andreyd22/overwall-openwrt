let access='active', ownership='free', outputs='available', online=true, calls=0;
function background() {}
function controls(a,o,p,c) { access=a; ownership=o; outputs=p; online=c; }
function api(path) {
 calls++;
 if (!online) die('network failure');
 if (path=='/me') return {id:42,access:{state:access},servers:[{id:'one',name:'VLESS',uri:'fixture'}]};
 if (path=='/wireguard') return {state:outputs=='access_required'?'access_required':'available',access:{state:outputs=='access_required'?'access_required':'active'},profiles:[{id:'1',state:outputs,ownership:{state:ownership}}]};
 die('unexpected path');
}
function count() { return calls; }
export { background, api, controls, count };

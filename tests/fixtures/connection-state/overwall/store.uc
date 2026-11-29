let persistent = { state: { protected:true, network:'lan', device:'br-lan',
 selected:'account', node:0, node_id:'vless:one',
 sources:[{id:'account',kind:'overwall',nodes:[{protocol:'vless',id:'vless:one'}]}] } };
let runtime = {};
function state() { return persistent.state; }
function write(k,v,temporary) { (temporary ? runtime : persistent)[k]=v; }
function read(k,temporary) { return (temporary ? runtime : persistent)[k]; }
function remove(k,temporary) { delete (temporary ? runtime : persistent)[k]; }
function foregroundWaiting() { return false; }
function random() { return 'fixture'; }
export { state, read, write, remove, foregroundWaiting, random };

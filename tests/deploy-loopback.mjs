/** Child-only preload for the unmodified copy of scripts/serve.mjs. */
import os from 'node:os'
import {Server} from 'node:net'
import {syncBuiltinESMExports} from 'node:module'

const simulatedIP='192.168.65.123'
// Stop serving the test fixture even if the runner is interrupted.
if(process.connected){
 process.once('disconnect',()=>process.exit(0))
 process.channel.unref()
}
os.networkInterfaces=()=>({en0:[{address:simulatedIP,family:'IPv4',internal:false}]})
syncBuiltinESMExports()

// Keep the two real HTTP listeners and their Host checks independent.
// Refuse any other listener, including the optional IPv6 loopback listener.
const listen=Server.prototype.listen
Server.prototype.listen=function(options,...args){
 const host=options?.host
 if(host!=='127.0.0.1'&&host!==simulatedIP)throw Error('Unexpected test listener')
 return listen.call(this,{...options,host:host===simulatedIP?'127.0.0.2':'127.0.0.1'},...args)
}
// Never probe an existing installation when the ephemeral port is occupied.
globalThis.fetch=async()=>{throw Error('No outgoing requests from isolated serve.mjs')}

// Aviso de fin de reparto (Web Push). La clave privada vive solo en la variable FIKA_PUSH de Vercel.
// El texto se arma acá, leyendo Supabase: quien llame a esta dirección no puede mandar mensajes propios.
const crypto=require('crypto');
const SUPA='https://ovceczfzjloioyjlkert.supabase.co/rest/v1',KEY='sb_publishable_BMhaLHzbxbmEOiST9Vaw6A_Ufs8PQe7';
const u8=s=>Buffer.from(s,'base64url');
const H=e=>Object.assign({apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},e||{});
const leer=async q=>{const r=await fetch(SUPA+'/'+q,{headers:H()});if(!r.ok)throw new Error('supabase '+r.status);return r.json();};
const setCfg=(key,value)=>fetch(SUPA+'/config',{method:'POST',headers:H({Prefer:'resolution=merge-duplicates,return=minimal'}),body:JSON.stringify([{key,value}])});

// RFC 8291 (aes128gcm)
function cifrar(texto,p256dh,auth,salt,ecdh){
  const cli=u8(p256dh);salt=salt||crypto.randomBytes(16);
  if(!ecdh){ecdh=crypto.createECDH('prime256v1');ecdh.generateKeys();}
  const pub=ecdh.getPublicKey(),h=(ikm,s,i,n)=>Buffer.from(crypto.hkdfSync('sha256',ikm,s,i,n));
  const ikm=h(ecdh.computeSecret(cli),u8(auth),Buffer.concat([Buffer.from('WebPush: info\0'),cli,pub]),32);
  const c=crypto.createCipheriv('aes-128-gcm',h(ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16),h(ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12));
  const rs=Buffer.alloc(4);rs.writeUInt32BE(4096);
  return Buffer.concat([salt,rs,Buffer.from([pub.length]),pub,c.update(Buffer.concat([Buffer.from(texto),Buffer.from([2])])),c.final(),c.getAuthTag()]);
}
function vapid(endpoint,pub,priv){
  const k=u8(pub),b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const d=b({typ:'JWT',alg:'ES256'})+'.'+b({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+43200,sub:'https://fika-app-one.vercel.app'});
  const key=crypto.createPrivateKey({format:'jwk',key:{kty:'EC',crv:'P-256',d:priv,x:k.subarray(1,33).toString('base64url'),y:k.subarray(33).toString('base64url')}});
  return 'vapid t='+d+'.'+crypto.sign('sha256',Buffer.from(d),{key,dsaEncoding:'ieee-p1363'}).toString('base64url')+', k='+pub;
}
const PERMITIDOS=/(^|\.)(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
async function enviar(s,msg,pub,priv){
  if(!PERMITIDOS.test(new URL(s.endpoint).hostname))return false;
  const r=await fetch(s.endpoint,{method:'POST',headers:{TTL:'14400',Urgency:'high','Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',Authorization:vapid(s.endpoint,pub,priv)},body:cifrar(JSON.stringify(msg),s.p256dh,s.auth)});
  if(r.status===404||r.status===410)await fetch(SUPA+'/push_suscripciones?id=eq.'+encodeURIComponent(s.id),{method:'PATCH',headers:H(),body:'{"anulado":true}'});
  return r.ok;
}
module.exports=async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  if(req.method==='OPTIONS')return res.status(204).end();
  const [pub,priv]=(process.env.FIKA_PUSH||'').trim().split('.');
  if(req.method==='GET')return res.status(200).json({clave:pub&&priv?pub:null});
  if(!pub||!priv)return res.status(503).json({error:'Falta FIKA_PUSH'});
  try{
    let b=req.body||{};if(typeof b==='string')b=JSON.parse(b);
    let subs=await leer('push_suscripciones?select=*&anulado=eq.false'),msg;
    if(b.tipo==='prueba'){subs=subs.filter(s=>s.id===b.id);msg={titulo:'FIKA',texto:'Listo: te aviso cuando el cadete termine el reparto.'};}
    else if(b.tipo==='fin'){
      const c=await leer('config?select=key,value&key=in.(cadete_recorrido_finalizado,cadete_recorrido_ids,cadete_push_fin)'),v=k=>(c.find(x=>x.key===k)||{}).value;
      if(v('cadete_recorrido_finalizado')!=='true'||v('cadete_push_fin')==='enviado')return res.status(200).json({enviados:0});
      await setCfg('cadete_push_fin','enviado');
      const ids=JSON.parse(v('cadete_recorrido_ids')||'[]'),ps=ids.length?await leer('pedidos?select=cadete_status,cadete_pago&id=in.('+ids.map(encodeURIComponent).join(',')+')'):[];
      const no=ps.filter(p=>p.cadete_status==='no_entregado').length,si=ps.filter(p=>p.cadete_status==='entregado').length;
      const ef=ps.reduce((a,p)=>{try{const g=typeof p.cadete_pago==='string'?JSON.parse(p.cadete_pago):p.cadete_pago;return a+(g&&g.tipo==='efectivo'?parseInt(g.monto)||0:0);}catch(e){return a;}},0);
      msg={titulo:'Reparto terminado',texto:si+' de '+ps.length+' entregados'+(no?' · '+no+' sin entregar':'')+(ef?' · efectivo $'+ef.toLocaleString('es-AR'):'')};
    }else return res.status(400).json({error:'tipo'});
    const r=await Promise.all(subs.map(s=>enviar(s,msg,pub,priv).catch(()=>false)));
    if(b.tipo==='fin'&&subs.length&&!r.some(Boolean))await setCfg('cadete_push_fin','');
    res.status(200).json({enviados:r.filter(Boolean).length});
  }catch(e){res.status(500).json({error:'No se pudo enviar'});}
};
module.exports.cifrar=cifrar;module.exports.vapid=vapid;

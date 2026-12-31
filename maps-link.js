// Abre un link corto de Google Maps y devuelve el punto (lat, lng) o, si no lo trae, la dirección (q).
const OK=/^(maps\.app\.goo\.gl|goo\.gl|(www\.|maps\.)?google\.(com|com\.ar))$/;
const N='(-?\\d{1,3}\\.\\d+)';
function coords(s){
  try{s=decodeURIComponent(s);}catch(e){}
  const m=new RegExp('!3d'+N+'!4d'+N).exec(s)||new RegExp('[?&](?:q|query|ll|destination|daddr)=(?:loc:)?'+N+',\\s*\\+?'+N).exec(s)||new RegExp('@'+N+','+N).exec(s);
  return m?{lat:+m[1],lng:+m[2]}:null;
}
module.exports=async(req,res)=>{
  let u;try{u=new URL(req.query.u);}catch(e){return res.status(400).json({error:'link'});}
  try{
    for(let i=0;i<6;i++){
      if(u.protocol!=='https:'||!OK.test(u.hostname))return res.status(400).json({error:'No es un link de Google Maps'});
      const c=coords(u.href);if(c)return res.status(200).json(c);
      const r=await fetch(u,{redirect:'manual'}),l=r.headers.get('location');
      if(l){u=new URL(l,u);continue;}
      const t=(await r.text()).slice(0,400000),m=new RegExp('(?:center=|markers=[^"&]*?)'+N+'(?:%2C|,)'+N).exec(t);
      if(m)return res.status(200).json({lat:+m[1],lng:+m[2]});
      break;
    }
    const q=u.searchParams.get('q')||(/\/maps\/place\/([^/]+)/.exec(u.pathname)||[])[1];
    if(q)return res.status(200).json({q:decodeURIComponent(q.replace(/\+/g,' '))});
    res.status(404).json({error:'sin punto'});
  }catch(e){res.status(502).json({error:'No se pudo abrir'});}
};
module.exports.coords=coords;

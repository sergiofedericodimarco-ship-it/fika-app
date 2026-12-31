// Solo recibe el aviso de fin de reparto. No toca el sw.js de la app.
self.addEventListener('install',function(){self.skipWaiting();});
self.addEventListener('activate',function(e){e.waitUntil(self.clients.claim());});
self.addEventListener('push',function(e){
  var d={titulo:'FIKA',texto:'El cadete finalizó el recorrido.'};
  try{if(e.data)d=e.data.json();}catch(x){}
  e.waitUntil(self.registration.showNotification(d.titulo,{body:d.texto,icon:'/icons/icon-192.png',tag:'fika-reparto'}));
});
self.addEventListener('notificationclick',function(e){e.notification.close();e.waitUntil(self.clients.openWindow('/'));});

/* Fixed local animation functions. All input strings are painted, never executed. */
window.StudioPresets={
 text(c,style,str,x,y,size,t,opts={}) {
  const p=Math.max(0,Math.min(1,t/.42)),e=MO.expoOut(p),white=opts.color||'#F5F3EC',accent=opts.accent||'#DFFF77';
  const base={size,fam:'Studio',color:white,align:'left'};
  c.save();c.font=`${size}px Studio`;const width=c.measureText(str).width;
  const draw=(text=str,extra={})=>TY.text(c,text,x,y,{...base,...extra});
  switch(style){
   case 'rise':TY.rise(c,str,x,y,p,base);break;
   case 'drop':c.beginPath();c.rect(x-size*.1,y-size*1.1,width+size*.2,size*1.5);c.clip();TY.text(c,str,x,y-size*(1-e),base);break;
   case 'slide-left':TY.text(c,str,x-size*(1-e),y,{...base,alpha:p});break;
   case 'slide-right':TY.text(c,str,x+size*(1-e),y,{...base,alpha:p});break;
   case 'scale-in':draw(str,{scale:.65+.35*e,ox:x,oy:y,alpha:p});break;
   case 'spring-pop':draw(str,{scale:.8+.2*MO.spring(Math.max(0,t),{duration:.4,bounce:.22}),ox:x,oy:y,alpha:Math.min(1,p*3)});break;
   case 'blur-reveal':c.filter=`blur(${(1-e)*size*.13}px)`;draw(str,{alpha:p});break;
   case 'typewriter':draw(str.slice(0,Math.ceil(str.length*p)));break;
   case 'word-stagger':{let dx=x;str.split(/\s+/).forEach((word,i)=>{const q=MO.at(t,i*.045,.24);TY.text(c,word,dx,y+(1-MO.expoOut(q))*size*.3,{...base,alpha:q});dx+=c.measureText(word+' ').width;});break;}
   case 'char-stagger':TY.charsIn(c,str,x,y,Math.max(0,t),{font:`${size}px Studio`,color:white,dur:.25,stagger:Math.min(.025,.2/Math.max(1,str.length)),dy:size*.4});break;
   case 'tracking-settle':draw(str,{track:(1-e)*size*.055,alpha:p});break;
   case 'outline-fill':c.strokeStyle=white;c.lineWidth=Math.max(1,size*.015);c.strokeText(str,x,y);c.beginPath();c.rect(x,y-size*1.2,width*p,size*1.6);c.clip();draw();break;
   case 'highlight-wipe':TY.marker(c,x-7,y-size,width+14,size*1.17,p,accent,.05);draw(str,{color:p>.65?'#101214':white,alpha:Math.min(1,p*3)});break;
   case 'split-lines':TY.text(c,str,x+(opts.line%2?1:-1)*size*.6*(1-e),y,{...base,alpha:p});break;
   case 'rotate-in':draw(str,{rot:(1-e)*-.09,ox:x,oy:y,alpha:p});break;
   case 'clip-reveal':c.beginPath();c.rect(x-2,y-size*1.2,(width+4)*e,size*1.6);c.clip();draw();break;
   default:throw new Error('Unknown text preset: '+style);
  }c.restore();
 },
 photo(c,style,img,t,W,H,duration) {
  if(!img)return;
  const p=MO.expoOut(MO.at(t,0,.5)),spring=MO.spring(Math.max(0,t),{duration:.55,bounce:.1});
  const maxW=W*.82,maxH=H*.44,ratio=img.naturalWidth/img.naturalHeight;
  const h=Math.min(maxH,maxW/ratio),w=h*ratio,x=(W-w)/2,y=H*.55-h/2;
  const image=(xx=x,yy=y,ww=w,hh=h)=>c.drawImage(img,xx,yy,ww,hh);
  const frame=(xx,yy,ww,hh)=>{c.fillStyle='#F5F3EC';c.fillRect(xx-7,yy-7,ww+14,hh+14);};
  c.save();c.shadowColor='#00000077';c.shadowBlur=24;
  switch(style){
   case 'photo-card':c.translate(W/2,H*.55+(1-spring)*H*.16);c.rotate((1-spring)*-.075+Math.sin(t*.5)*.012);frame(-w/2,-h/2,w,h);image(-w/2,-h/2);break;
   case 'polaroid':c.translate(W/2,H*.55);c.rotate((1-p)*.15-.035);c.scale(.8+.2*p,.8+.2*p);c.fillStyle='#F5F3EC';c.fillRect(-w/2-14,-h/2-14,w+28,h+H*.035);image(-w/2,-h/2);break;
   case 'split-panel':{const gap=W*.02*(1-p)+8;for(let i=0;i<2;i++){const dx=x+i*(w/2+gap)+(i?1:-1)*(1-p)*W*.12;c.drawImage(img,i*img.naturalWidth/2,0,img.naturalWidth/2,img.naturalHeight,dx,y,w/2,h);}break;}
   case 'filmstrip':{c.beginPath();c.rect(W*.06,H*.34,W*.88,H*.42);c.clip();const fw=W*.53,fh=Math.min(H*.4,fw/ratio),offset=(t/duration)*W*.12;for(let i=-1;i<3;i++){const xx=W*.2+i*(fw+14)-offset+(1-p)*W*.15;frame(xx,H*.55-fh/2,fw,fh);image(xx,H*.55-fh/2,fw,fh);}break;}
   case 'stacked-cards':c.translate(W/2,H*.55+(1-p)*H*.12);for(let i=2;i>=0;i--){c.save();c.rotate((i-1)*.055*p);c.translate(i*12,-i*12);frame(-w/2,-h/2,w,h);image(-w/2,-h/2);c.restore();}break;
   case 'rounded-window':c.beginPath();c.roundRect(x,y,w,h*p,Math.min(40,h*p/2));c.clip();image();break;
   case 'circle-window':c.beginPath();c.arc(W/2,H*.55,Math.min(W*.4,H*.22)*p,0,Math.PI*2);c.clip();{const side=Math.min(W*.8,H*.44),crop=Math.min(img.naturalWidth,img.naturalHeight);c.drawImage(img,(img.naturalWidth-crop)/2,(img.naturalHeight-crop)/2,crop,crop,W/2-side/2,H*.55-side/2,side,side);}break;
   case 'diagonal-window':c.beginPath();c.moveTo(x,y);c.lineTo(x+w*p,y);c.lineTo(x+w,y+h*p);c.lineTo(x,y+h);c.closePath();c.clip();image();break;
   case 'inset-detail':image();{const side=Math.min(W*.3,H*.16),q=MO.expoOut(MO.at(t,.2,.45));c.globalAlpha=q;c.strokeStyle='#DFFF77';c.lineWidth=3;c.beginPath();c.moveTo(W/2,H*.55);c.lineTo(W*.72,H*.68);c.stroke();c.fillStyle='#F5F3EC';c.fillRect(W*.63-6,H*.6-6,side+12,side+12);const crop=Math.min(img.naturalWidth,img.naturalHeight)*.35;c.drawImage(img,(img.naturalWidth-crop)/2,(img.naturalHeight-crop)/2,crop,crop,W*.63,H*.6,side,side);}break;
   case 'floating-tiles':for(let row=0;row<2;row++)for(let col=0;col<2;col++){const q=MO.expoOut(MO.at(t,(row+col)*.055,.45));c.drawImage(img,col*img.naturalWidth/2,row*img.naturalHeight/2,img.naturalWidth/2,img.naturalHeight/2,x+col*w/2+(col?1:-1)*(1-q)*W*.08,y+row*h/2+(row?1:-1)*(1-q)*H*.06,w/2,h/2);}break;
   default:throw new Error('Unknown composition preset: '+style);
  }c.restore();
 },
 effect(c,style,t,W,H,accent,label='') {
  const p=MO.expoOut(MO.at(t,0,.5));c.save();c.strokeStyle=accent;c.fillStyle=accent;c.lineWidth=Math.max(2,W*.003);c.globalAlpha=.7;
  const x=W*.15,y=H*.37,w=W*.7,h=H*.32;
  switch(style){
   case 'none':break;
   case 'underline':c.fillRect(W*.075,H*.31,W*.2*p,Math.max(2,H*.002));break;
   case 'brackets':for(const [xx,yy,sx,sy] of [[x,y,1,1],[x+w,y,-1,1],[x,y+h,1,-1],[x+w,y+h,-1,-1]]){c.beginPath();c.moveTo(xx,yy+sy*H*.025*p);c.lineTo(xx,yy);c.lineTo(xx+sx*W*.05*p,yy);c.stroke();}break;
   case 'orbit-ring':c.beginPath();c.ellipse(W*.5,H*.54,W*.34,H*.16,-.25,t*1.3,t*1.3+Math.PI*1.3*p);c.stroke();break;
   case 'scan-line':if(t<.9){c.globalAlpha=Math.sin(Math.PI*Math.min(1,t/.9))*.7;c.fillRect(x,y+h*Math.min(1,t/.9),w,3);}break;
   case 'corner-label':TY.text(c,label,W*.075-(1-p)*W*.08,H*.76,{size:Math.min(W*.035,H*.03),fam:'Studio',color:accent,align:'left',alpha:p});break;
   case 'grid-reveal':c.globalAlpha=.12*Math.max(0,1-t/1.5);for(let i=1;i<6;i++){c.beginPath();c.moveTo(x+w*i/6,y);c.lineTo(x+w*i/6,y+h*p);c.stroke();c.beginPath();c.moveTo(x,y+h*i/6);c.lineTo(x+w*p,y+h*i/6);c.stroke();}break;
   case 'spotlight':{const g=c.createRadialGradient(W*(.4+.1*p),H*.52,W*.16,W*.5,H*.52,W*.7);g.addColorStop(0,'#00000000');g.addColorStop(1,'#00000088');c.fillStyle=g;c.fillRect(0,H*.33,W,H*.43);break;}
   case 'echo-outline':for(let i=0;i<3;i++){const q=MO.at(t,i*.09,.65);c.globalAlpha=(1-q)*.35;c.strokeRect(x-q*W*.04,y-q*H*.02,w+q*W*.08,h+q*H*.04);}break;
   default:throw new Error('Unknown effect preset: '+style);
  }c.restore();
 }
};

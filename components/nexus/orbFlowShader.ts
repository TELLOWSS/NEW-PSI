// Rotating spherical layers share the existing compositor, camera and animation clock.
// u_flow = outstanding work intensity, confirmation, wave phase. No site identifiers.
export const ORB_FLOW = `
uniform vec3 u_flow;
#define t (1.35 + u_time * 1.86)
#define warn u_flow.x
#define done u_flow.y
#define pulse u_flow.z
mat2 spin(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float flowNoise(vec3 p){
 vec3 q=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(q),hash(q+vec3(1,0,0)),f.x),mix(hash(q+vec3(0,1,0)),hash(q+vec3(1,1,0)),f.x),f.y),mix(mix(hash(q+vec3(0,0,1)),hash(q+vec3(1,0,1)),f.x),mix(hash(q+vec3(0,1,1)),hash(q+vec3(1,1,1)),f.x),f.y),f.z);
}
float sat(float x){return clamp(x,0.,1.);}
float b(float x){return 1./(1.+x*x);}
vec3 flow(vec3 p,float tm,float layer){
 p.xz*=spin(u_shell.z+tm*.21+layer*.87);
 p.yz*=spin(u_shell.w+.31*sin(.4*tm+layer));
 p.xy*=spin(.58+.54*sin(1.9*p.z+.48*tm+layer));
 vec3 k=p*2.45+vec3(0.,0.,tm*.24);
 float n=flowNoise(k);k+=n*.9;
 float detail=flowNoise(k*3.4+vec3(.21*tm,0,0))-.5;
 float f=p.y+.36*sin(3.*p.x+tm*.57+layer)*cos(2.2*p.z+tm*.47)+.49*(n-.5)+.073*detail;
 float cloud=flowNoise(k*7.+detail*1.7);
 float a=f+.021*(cloud-.5);
 float g=sin(7.*a+layer*3.7+tm*.45)+.25*sin(17.*f-tm*.5);

 float fine=sin(147.*a+tm*2.8+sin(tm+f*34.)*.67);
 float spark=pow(sat(.5+.5*fine),9.);
 float web=b(4.6*g)+.55*b(13.*g)+1.5*b(49.*g);
 float gauze=.5+.5*cos(13.*a+tm*.9);
 float cut=.28+.72*flowNoise(2.2*k+tm*.11);
 float energy=(web*(.75+spark)+(.22+spark*.84)*gauze+.06)*cut*cut;
 vec3 tint=mix(vec3(.025,.09,1.15),vec3(.035,1.21,1.44),smoothstep(-.6,.6,p.x+.6*n-.15));
 tint=mix(tint,vec3(.39,.17,1.3),sat(-1.3*p.y-.07));
 tint=mix(tint,vec3(.07,1.36,.88),done*.85);
 return (tint+vec3(.69,.75,.72)*b(g*25.))*energy*(.48+cloud);
}
vec3 aurora(vec2 u){
 float r=length(u),v=abs(r-1.),z=sqrt(max(0.,1.-r*r)),m=atan(u.y,u.x);
 float tm=t*.76;

 vec2 focus=vec2(.64,.38);
 float dist=length(u-focus);
 float spot=warn*b(dist*2.6);
 float swirl=warn*1.1*exp(-dist*2.)*sin(t*.85+dist*9.);
 vec2 q=focus+(u-focus)*spin(swirl);
 vec3 p=vec3(q,z);
 float rimlight=.55+.26*sin(3.*m-.61*tm)+.19*sin(5.*m+tm*.46);
 vec3 blue=mix(vec3(.032,.36,1.),vec3(.0,1.,.91),.5+.48*sin(2.*m-.4*tm));
 blue=mix(blue,vec3(.07,1.,.65),done*.85);
 vec3 warm=vec3(1.,.29,.043);
 blue=mix(blue,warm,spot);
 vec3 col=blue*(.18*b(v*6.)+.35*b(v*32.)+.6*b(v*124.))*rimlight;
 if(r<1.){
  vec3 field=flow(p,tm,0.)*1.22;
  field+=flow(vec3(q*1.03,-z),tm*.84,1.7)*.41;
  #ifndef LITE
  field+=flow(vec3(q*.86,z*.72),tm*1.18,3.8)*.54;
  #endif
  float shade=sat(.7+.5*cos(m*2.-tm*.48)+.27*sin(tm*.63+u.y*3.));
  field*=.57+.82*shade;
  field+=blue*.28*pow(1.-z,2.)+vec3(.011,.038,.092)*(.6+.4*z);
  float amber=(1.-smoothstep(.08,.96,dist))*warn;
  field=mix(field,vec3(1.7,.34,.048)*dot(field,vec3(.25,1.,.55)),amber);
  col+=field*smoothstep(0.,.018,1.-r);
  col+=blue*pow(1.-z,4.)*.76;
 }
 col+=(blue+vec3(.41,.51,.54))*b(v*390.)*(.46+1.5*rimlight);
 col+=(blue+.35)*b((r-.973)*540.)*rimlight*.29;
 col+=spot*warm*(.56+1.3*b(dist*8.)+3.*b(dist*30.))*(.87+.13*sin(t*4.));
 col+=warn*vec3(1.,.71,.28)*b((u.y-focus.y)*270.)*b((u.x-focus.x)*3.)*.9;
 float wave=abs(dist-1.82*pulse);
 col+=(mix(warm,vec3(.15,1.,.74),done)*(.5*b(13.*wave)+.65*b(81.*wave)))*(1.-smoothstep(.28,1.,pulse))*smoothstep(.0,.07,pulse);
 col*=1.-smoothstep(1.22,1.48,r);
 return 1.-exp(-1.05*col);
}
#undef t
#undef warn
#undef done
#undef pulse
`;

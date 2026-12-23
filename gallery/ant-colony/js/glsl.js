export const NOISE = /* glsl */`
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
vec2 cells(vec3 p){vec3 i=floor(p),f=fract(p);float d=9.;float id=0.;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(x,y,z),o=h33(i+g);float q=length((g+o*.8+.1-f));if(q<d){d=q;id=h13(i+g+3.3);}}return vec2(d,id);}
`;
export const SOIL = /* glsl */`
vec3 soil(vec3 p,float moist){
 float w=(fbm(p*vec3(.09,.05,.09))-.5)*7.;float d=-p.y+w;
 vec3 c=mix(vec3(.060,.037,.022),vec3(.165,.092,.045),smoothstep(1.2,6.,d));
 c=mix(c,vec3(.27,.135,.058),smoothstep(12.,16.5,d));c=mix(c,vec3(.36,.235,.125),smoothstep(23.,26.,d));
 c*=mix(.82,1.16,vn(vec3(p.x*.12,d*1.6,p.z*.12)));
 vec3 pr=vec3(p.x*.8+p.y*.6,p.y*.8-p.x*.6,p.z);float g=vn(pr*11.)*.6+vn(pr.yxz*23.)*.4,b=fbm(pr*1.7);c*=.62+.38*g+.42*b;
 vec2 q=cells(p*.62);float st=step(.86,q.y)*smoothstep(.34,.27,q.x);c=mix(c,mix(vec3(.20,.165,.13),vec3(.40,.30,.20),fract(q.y*57.))*(.6+.5*g)*(1.1-q.x),st);
 vec2 q2=cells(p*2.3+9.);c=mix(c,c*mix(.45,2.1,fract(q2.y*31.)),step(.7,q2.y)*smoothstep(.3,.2,q2.x)*.7);
 float r=abs(vn(vec3(p.x*.55+1.1*vn(p*.45),p.y*.09,p.z*.5))-.5);c=mix(c,vec3(.36,.27,.17),smoothstep(.009,.003,r)*smoothstep(11.,2.,d)*smoothstep(.2,1.5,d)*.55);
 return c*mix(1.12,.5,clamp(moist,0.,1.)*smoothstep(26.,0.,d*.8));}
`;

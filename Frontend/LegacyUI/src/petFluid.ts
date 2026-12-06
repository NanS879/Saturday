/** Small incompressible 2-D flow field: advection, viscosity, pressure projection.
 * Used as an internal volume texture, not a pre-scripted oscillation. */
export class PetFluid {
 readonly size=40
 readonly ink=new Float32Array(this.size*this.size)
 readonly pixels=new Uint8Array(this.size*this.size*4)
 private u=new Float32Array(this.ink.length)
 private v=new Float32Array(this.ink.length)
 private a=new Float32Array(this.ink.length)
 private b=new Float32Array(this.ink.length)
 private pressure=new Float32Array(this.ink.length)
 private nextPressure=new Float32Array(this.ink.length)
 private divergence=new Float32Array(this.ink.length)
 private age=0
 constructor(){
  const n=this.size
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const dx=x/n-.35,dy=y/n-.58,ex=x/n-.67,ey=y/n-.33
   this.ink[x+y*n]=Math.min(1,Math.exp(-(dx*dx+dy*dy)*55)*.95+Math.exp(-(ex*ex+ey*ey)*85)*.7)
   this.u[x+y*n]=-(y/n-.5)*18;this.v[x+y*n]=(x/n-.5)*18
  }
  this.updatePixels()
 }
 private sample(f:Float32Array,x:number,y:number){
  const n=this.size;x=Math.max(.5,Math.min(n-1.501,x));y=Math.max(.5,Math.min(n-1.501,y))
  const ix=Math.floor(x),iy=Math.floor(y),sx=x-ix,sy=y-iy,i=ix+iy*n
  return (f[i]*(1-sx)+f[i+1]*sx)*(1-sy)+(f[i+n]*(1-sx)+f[i+n+1]*sx)*sy
 }
 step(dt:number,impulseX=0,impulseY=0,energy=1){
  dt=Math.min(.04,Math.max(0,dt));if(!dt)return
  this.age+=dt;const n=this.size
  // Two moving, counter-rotating vortices stretch the visible plumes.
  const cx=n*(.5+.19*Math.sin(this.age*.65)),cy=n*(.5+.19*Math.cos(this.age*.49))
  const decay=Math.exp(-.38*dt)
  for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
   const i=x+y*n,dx=(x-cx)/n,dy=(y-cy)/n,r=dx*dx+dy*dy
   const vortex=Math.exp(-r*22)*energy
   const ex=(x-(n-cx))/n,ey=(y-(n-cy))/n
   const counter=Math.exp(-(ex*ex+ey*ey)*28)*energy*.8
   const drag=Math.exp(-r*9)
   this.u[i]=(this.u[i]+(-dy*vortex*220+ey*counter*220+impulseX*drag*2.5)*dt)*decay
   this.v[i]=(this.v[i]+(dx*vortex*220-ex*counter*220+impulseY*drag*2.5)*dt)*decay
  }
  // Semi-Lagrangian velocity advection and a small viscosity term.
  for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
   const i=x+y*n,bx=x-this.u[i]*dt,by=y-this.v[i]*dt
   this.a[i]=this.sample(this.u,bx,by)*.98+(this.u[i-1]+this.u[i+1]+this.u[i-n]+this.u[i+n])*.005
   this.b[i]=this.sample(this.v,bx,by)*.98+(this.v[i-1]+this.v[i+1]+this.v[i-n]+this.v[i+n])*.005
  }
  this.u.set(this.a);this.v.set(this.b);this.pressure.fill(0)
  for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
   const i=x+y*n;this.divergence[i]=.5*(this.u[i+1]-this.u[i-1]+this.v[i+n]-this.v[i-n])
  }
  for(let pass=0;pass<18;pass++){
   for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
    const i=x+y*n;this.nextPressure[i]=(this.pressure[i-1]+this.pressure[i+1]+this.pressure[i-n]+this.pressure[i+n]-this.divergence[i])*.25
   }
   const swap=this.pressure;this.pressure=this.nextPressure;this.nextPressure=swap
  }
  for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
   const i=x+y*n
   this.u[i]-=.5*(this.pressure[i+1]-this.pressure[i-1]);this.v[i]-=.5*(this.pressure[i+n]-this.pressure[i-n])
   const d=this.sample(this.ink,x-this.u[i]*dt,y-this.v[i]*dt)
   const px=.5+.22*Math.cos(this.age*.56),py=.5+.22*Math.sin(this.age*.43)
   const source=Math.exp(-((x/n-px)**2+(y/n-py)**2)*105)
   this.a[i]=Math.max(0,Math.min(1,d*Math.exp(-.14*dt)+source*.75*dt))
  }
  this.ink.set(this.a);this.updatePixels()
 }
 private updatePixels(){for(let i=0;i<this.ink.length;i++){const p=i*4,v=Math.round(this.ink[i]*255);this.pixels[p]=v;this.pixels[p+1]=v;this.pixels[p+2]=v;this.pixels[p+3]=255}}
}

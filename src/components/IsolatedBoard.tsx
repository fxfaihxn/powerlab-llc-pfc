import {Board} from './SchematicLightbox'; import {dabGuide,flybackGuide,forwardGuide} from '../data/circuitModes'
import {coil,wire,junction,status,Mosfet,PowerDiode} from './PowerSymbols'; import {usePhase} from './Microscope'; import type {simulateFlyback} from '../engine/flyback'
import type {simulateForward} from '../engine/forward'; import type {simulateDab} from '../engine/dab'
type Flyback=ReturnType<typeof simulateFlyback>
type Forward=ReturnType<typeof simulateForward>
type Dab=ReturnType<typeof simulateDab>
// Both currents are signed from the upper terminal down through the winding.
function Transformer({pri,sec,invert=false}:{pri:number,sec:number,invert?:boolean}){
  const winding='M0 0h14'+' a16 16 0 0 1 0 32'.repeat(4)+'H0'
  return <><path d="M490 112V288 M510 112V288" stroke="#94aabe" strokeWidth="6"/><g transform="translate(430 136)">{wire(winding,pri,false,'primary')}</g>
    <g transform="translate(570 136) scale(-1 1)">{wire(winding,sec,true,'secondary')}</g><circle cx="449" cy="117" r="7" fill="#fff" stroke="none"/>
    <circle cx="551" cy={invert?283:117} r="7" fill="#fff" stroke="none"/><text x="500" y="326">{invert?'反极性':'同极性'}</text></> }
function Output({forward=false,rectified,inductor,load,vOut,conduct}:{forward?:boolean,rectified:number,inductor:number,load:number,vOut:number,conduct:boolean }){
  const freewheel=inductor-rectified, capacitor=inductor-load, name=forward?'D3':'D1'
  return <>{wire('M570 136H596V66H646',rectified,true)}<PowerDiode x={664} y={66} name={name} current={rectified}/>{status(664,118,name,conduct)}
    {wire('M682 66H734',rectified,true)}{wire('M734 337H596V264H570',rectified,true)}{forward&&<>{wire('M734 337V222',freewheel,true)}
      <PowerDiode x={734} y={204} angle={-90} name="D4" current={freewheel}/>{status(682,213,'D4',!conduct)}{wire('M734 186V66',freewheel,true)}
      {junction(734,66)}{junction(734,337)}<text x="795" y="34">Lo</text></>}{wire(forward?'M734 66H750'+coil()+'H863':'M734 66H863',inductor,true)}
    {wire('M863 337H734',inductor,true)}{wire('M863 66H965V158',load,true,'load')}<path d="M965 158l-12 11 24 15 -24 15 24 15 -24 15 12 11" className="gold"/>
    {wire('M965 240V337H863',load,true,'load')}{wire('M863 66V188',capacitor,true,'Co')}{wire('M863 212V337',capacitor,true,'Co')}
    <path d="M837 188H889 M837 212H889" stroke="#ffce79"/>{junction(863,66)}{junction(863,337)}<text x="804" y="207">Co</text><text x="924" y="34">{+vOut.toFixed(2)} V</text></> }
export function FlybackBoard({op,vin,power}:{op:Flyback,vin:number,power:number}){
  const {phase}=usePhase(), {q1On:on,d1On:off,rcdOn,iPri,iSec}=op.at(phase), stage=on?'Q1 ON · 原边储能，Co 供电':rcdOn?'RCD 钳位吸收漏感尖峰（慢放观察）': off?'D1 ON · 副边释放磁能':'DCM · 两侧截止，漏极自由振铃'
  const clamp=rcdOn?op.peak*(1-(phase-op.duty)/op.clampTime):0, winding=iPri+clamp
  return <Board inspect={t=>{
    const s=op.at(t)
    return [flybackGuide(op,t),s.q1On?'励磁电感':s.rcdOn?'钳位电容与电阻':s.d1On?'输出电容与负载':'Co 供负载']
  }} title="反激 Flyback" badge={op.mode+' · 12 V'} warning={op.vdsPeak>=600} stage={stage} guide={flybackGuide(op,phase)}>
    <circle cx="44" cy="200" r="34"/><text x="44" y="208">DC</text><text x="84" y="103">{vin}V</text>{wire('M44 166V54H181',iPri)}{wire('M181 54H325V136H430',winding)}
    {wire('M430 264H325',winding)}{junction(325,264)}{junction(181,54)}{wire('M325 264V286',iPri)}<Mosfet x={325} y={322} name="Q1" current={iPri} on={on}/>
    {wire('M325 358V380H44V234',iPri)}<text x="181" y="31">RCD</text>{wire('M325 264H181V237',clamp,true)}<PowerDiode x={181} y={219} name="Dc" angle={-90} current={clamp}/>
    <text x="236" y="226">Dc</text>{wire('M181 201V180H125V142',clamp,true)}<path d="M105 142H145 M105 121H145" stroke={rcdOn?'#ffce79':'#8198b2'}/><text x="165" y="138">C</text>
    {wire('M125 121V84H181V54',clamp,true)}<path className={rcdOn?'gold':'idle'} d="M181 84H236V100l-10 8 20 12 -20 12 20 12 -10 9V180H181"/><text x="275" y="138">R</text>
    {junction(181,84)}{junction(181,180)}<Transformer pri={winding} sec={-iSec} invert/>
    <Output conduct={off} rectified={iSec} inductor={iSec} load={power/op.vOut} vOut={op.vOut}/></Board> }
function Bridge({right=false,body=[],gates,forward=false,volts,i}:{right?:boolean,body?:boolean[],gates:boolean[],forward?:boolean,volts:number,i:number }){
  const x=(v:number)=>right?1000-v:v, currents=[i,-i,-i,i].map((amp,k)=>gates[k]||body[k]?amp:0), port=currents[0]+currents[2], ac=right?'secondary-lead':'primary-lead'
  return <>{wire(`M${x(42)} 166V18H${x(163)}`,port,right,right?'V2':'V1')}{wire(`M${x(163)} 18H${x(333)}`,currents[2],right)}{wire(`M${x(333)} 382H${x(163)}`,currents[3],right)}
    {wire(`M${x(163)} 382H${x(42)}V234`,port,right,right?'V2':'V1')}<circle cx={x(42)} cy="200" r="34"/><text x={x(42)} y="208">{right?'V2':'V1'}</text>
    <text x={x(88)} y="147">{+volts.toFixed(1)}V</text>{gates.map((on,k)=>{
      const top=k%2===0,far=k>=2, y=top?76:324,cx=x(far?333:163),tap=far?264:136, diode=forward&&(k===1||k===2), labelX=(right?-1:1)*(far?73:-83)
      const name=diode?'D'+k:'Q'+(forward&&k===3?2:k+(right?5:1)), half=diode?18:36
      return <g key={name}>{wire(`M${cx} ${top?18:tap}V${y-half}`,currents[k],right||diode)}{diode?<><PowerDiode x={cx} y={y} name={name} angle={-90} current={currents[k]}/>
          {status(cx+labelX,y-5,name,on)}</>: <Mosfet x={cx} y={y} name={name} on={on} body={body[k]} current={currents[k]} labelX={labelX}/>}
        {wire(`M${cx} ${y+half}V${top?tap:382}`,currents[k],right||diode)}</g> })}
    {wire(`M${x(163)} 136H${x(319)}Q${x(333)} 112 ${x(347)} 136H${x(!forward&&!right?354:430)}`,i,right,ac)}{wire(`M${x(430)} 264H${x(333)}`,i,right)}
    {junction(x(163),136)}{junction(x(333),264)}{junction(x(163),18)}{junction(x(163),382)}</> }
export function ForwardBoard({op,vin}:{op:Forward,vin:number}){
  const {phase}=usePhase(), {q1On:on,d1On:reset,iPri,iReset,iLout}=op.at(phase), stage=on?'Q1 + Q2 ON · D3 同步传能':reset?'D1 + D2 回馈母线 · D4 续流':'磁复位完成 · D4 续流', i=iPri+iReset
  const sec=on?iLout:0
  return <Board inspect={t=>{
    const row=forwardGuide(op,t)
    return [row,['Lo 与负载','输入母线与负载','Lo 供负载'][row.current]]
  }} title="双管正激 Forward" warning={op.saturationWarning} badge={op.saturationWarning?'磁饱和预警':op.vOut.toFixed(1)+' V'} stage={stage} guide={forwardGuide(op,phase)}>
    <Bridge forward gates={[on,reset,reset,on]} volts={vin} i={i}/><Transformer pri={i} sec={-sec}/>
    <Output forward conduct={on} rectified={sec} inductor={iLout} load={op.powerOut/op.vOut} vOut={op.vOut}/></Board> }
export function DabBoard({op,v1,v2,shift}:{shift:number,op:Dab,v1:number,v2:number}){
  const {phase,snapshot}=usePhase(), flow=Math.sign(op.power)
  function bridgeAt(t:number,id?:string){
    const dead=id==='dab-dead', {gates,iLk}=op.at(t), secondary=-iLk*op.m*v1/v2
    const drive=gates.map((on,k)=>on&&!(dead&&(k<4||!shift)))
    const body=gates.map((_,k)=>dead&&(k<4||!shift)&&(k<4?iLk:secondary)*[1,-1,-1,1][k%4]<-1e-10)
    return {dead,drive,body,iLk,secondary,guide:dabGuide(op,shift,t,dead,drive,body)}
  }
  const {guide,dead,drive,body,iLk,secondary}=bridgeAt(phase,snapshot)
  const stage=(dead?'死区换流 · ':'')+(flow>0?'正向充电 V1 → V2':flow<0?'反向回馈 V2 → V1':'零移相 · 净功率为零')
  return <Board inspect={(t,id)=>{
    const point=bridgeAt(t,id)
    return [point.guide,point.dead?'桥臂换流':!flow?'无净传能':point.guide.current===0?'移相电感':flow>0?'副边 V2':'原边 V1']
  }} title="双有源桥 DAB" badge={op.power.toFixed(0)+' W'} stage={stage} guide={guide}>
    <Bridge body={body.slice(0,4)} gates={drive.slice(0,4)} volts={v1} i={iLk}/><Bridge right body={body.slice(4)} gates={drive.slice(4)} volts={v2} i={secondary}/>
    {wire('M354 136'+coil(12,3)+'H430',iLk)}<text x="391" y="177">Lk</text><Transformer pri={iLk} sec={secondary}/>
    {flow!==0&&<g data-direction={flow>0?'forward':'reverse'} transform={`translate(500 58) scale(${flow} 1)`}>{wire('M-51 0H51',Math.abs(op.power)/v1,flow<0,'net-power')}</g>}
    <text x="500" y="39">P</text></Board> }

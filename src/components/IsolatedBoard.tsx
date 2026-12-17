import {Board} from './SchematicLightbox'
import {dabGuide,flybackGuide,forwardGuide} from '../data/circuitModes'
import {Conductor as Wire,Junction,Mosfet,PowerDiode} from './PowerSymbols'
import {usePhase} from './Microscope'
import type {simulateFlyback} from '../engine/flyback'
import type {simulateForward} from '../engine/forward'
import type {simulateDab} from '../engine/dab'

type Flyback=ReturnType<typeof simulateFlyback>
type Forward=ReturnType<typeof simulateForward>
type Dab=ReturnType<typeof simulateDab>

// Both currents are signed from the upper terminal down through the winding.
function Transformer({pri,sec,invert=false}:{pri:number,sec:number,invert?:boolean}){
  const winding='M0 0h14 a16 16 0 0 1 0 32 a16 16 0 0 1 0 32 a16 16 0 0 1 0 32 a16 16 0 0 1 0 32H0'
  return <>
    <path d="M490 112V288 M510 112V288" stroke="#94aabe" strokeWidth="6"/>
    <g transform="translate(430 136)"><Wire flow="primary" d={winding} current={pri}/></g>
    <g transform="translate(570 136) scale(-1 1)"><Wire flow="secondary" d={winding} current={sec} gold/></g>
    <circle cx="449" cy="117" r="7" fill="#fff" stroke="none"/>
    <circle cx="551" cy={invert?283:117} r="7" fill="#fff" stroke="none"/>
    <text x="500" y="326">{invert?'反极性':'同极性'}</text>
  </>
}

function Output({forward=false,rectified,inductor,load,vOut,conduct}:{
  forward?:boolean,rectified:number,inductor:number,load:number,vOut:number,conduct:boolean
}){
  const freewheel=inductor-rectified
  const capacitor=inductor-load
  const name=forward?'D3':'D1'
  return <>
    <Wire d="M570 136H596V66H646" current={rectified} gold/>
    <PowerDiode x={664} y={66} name={name} current={rectified}/>
    <text x="664" y="118">{name}</text>
    <text x="664" y="151" className={conduct?'on':'off'}>{conduct?'ON':'OFF'}</text>
    <Wire d="M682 66H734" current={rectified} gold/>
    <Wire d="M734 337H596V264H570" current={rectified} gold/>
    {forward&&<>
      <Wire d="M734 337V222" current={freewheel} gold/>
      <PowerDiode x={734} y={204} angle={-90} name="D4" current={freewheel}/>
      <text x="682" y="213">D4</text>
      <text x="682" y="246" className={!conduct?'on':'off'}>{conduct?'OFF':'ON'}</text>
      <Wire d="M734 186V66" current={freewheel} gold/>
      <Junction x={734} y={66}/><Junction x={734} y={337}/>
      <text x="795" y="34">Lo</text>
    </>}
    <Wire d={forward?'M734 66H750a12 12 0 0 1 24 0 a12 12 0 0 1 24 0 a12 12 0 0 1 24 0 a12 12 0 0 1 24 0H863':'M734 66H863'}
      current={inductor} gold/>
    <Wire d="M863 337H734" current={inductor} gold/>
    <Wire flow="load" d="M863 66H965V158" current={load} gold/>
    <path d="M965 158l-12 11 24 15 -24 15 24 15 -24 15 12 11" className="gold"/>
    <Wire flow="load" d="M965 240V337H863" current={load} gold/>
    <Wire flow="Co" d="M863 66V188" current={capacitor} gold/>
    <Wire flow="Co" d="M863 212V337" current={capacitor} gold/>
    <path d="M837 188H889 M837 212H889" stroke="#ffce79"/>
    <Junction x={863} y={66}/><Junction x={863} y={337}/>
    <text x="804" y="207">Co</text><text x="924" y="34">{+vOut.toFixed(2)} V</text>
  </>
}

export function FlybackBoard({op,vin,power}:{op:Flyback,vin:number,power:number}){
  const {phase}=usePhase()
  const {q1On:on,d1On:off,rcdOn,iPri,iSec}=op.at(phase)
  const stage=on?'Q1 ON · 原边储能，Co 供电':rcdOn?'RCD 钳位吸收漏感尖峰（教学慢放）':
    off?'D1 ON · 副边释放磁能':'DCM · 两侧截止，漏极自由振铃'
  // The local clamp is drawn as a leakage-current pulse. The model has
  // no R or C values, so only show the fast charging loop, not an invented
  // bleed current through the parallel resistor.
  const clamp=rcdOn?op.peak*(1-(phase-op.duty)/op.clampTime):0
  const winding=iPri+clamp
  return <Board title="反激 Flyback" badge={op.mode+' · 12 V'} warning={op.vdsPeak>=600}
    stage={stage} guide={flybackGuide(op,phase)}>
    <circle cx="44" cy="200" r="34"/><text x="44" y="208">DC</text><text x="84" y="103">{vin}V</text>
    <Wire d="M44 166V54H181" current={iPri}/>
    <Wire d="M181 54H325V136H430" current={winding}/>
    <Wire d="M430 264H325" current={winding}/>
    <Junction x={325} y={264}/><Junction x={181} y={54}/>
    <Wire d="M325 264V286" current={iPri}/>
    <Mosfet x={325} y={322} name="Q1" current={iPri} on={on}/>
    <Wire d="M325 358V380H44V234" current={iPri}/>
    <text x="181" y="31">RCD</text>
    <Wire d="M325 264H181V237" current={clamp} gold/>
    <PowerDiode x={181} y={219} name="Dc" angle={-90} current={clamp}/>
    <text x="236" y="226">Dc</text>
    <Wire d="M181 201V180H125V142" current={clamp} gold/>
    <path d="M105 142H145 M105 121H145" stroke={rcdOn?'#ffce79':'#8198b2'}/>
    <text x="165" y="138">C</text>
    <Wire d="M125 121V84H181V54" current={clamp} gold/>
    <path className={rcdOn?'gold':'idle'} d="M181 84H236V100l-10 8 20 12 -20 12 20 12 -10 9V180H181"/>
    <text x="275" y="138">R</text>
    <Junction x={181} y={84}/><Junction x={181} y={180}/>
    <Transformer pri={winding} sec={-iSec} invert/>
    <Output conduct={off} rectified={iSec} inductor={iSec} load={power/op.vOut} vOut={op.vOut}/>
  </Board>
}

// i is positive leaving the first leg toward the dotted terminal.
// A negative rail current returns energy to the DC port. The far rail
// segments carry only the current of the second leg, not the whole bridge.
function Bridge({right=false,body=[],gates,forward=false,volts,i}:{
  right?:boolean,body?:boolean[],gates:boolean[],forward?:boolean,volts:number,i:number
}){
  const x=(v:number)=>right?1000-v:v
  const currents=[i,-i,-i,i].map((amp,k)=>gates[k]||body[k]?amp:0)
  const port=currents[0]+currents[2]
  const ac=right?'secondary-lead':'primary-lead'
  return <>
    <Wire flow={right?'V2':'V1'} d={`M${x(42)} 166V18H${x(163)}`} current={port} gold={right}/>
    <Wire d={`M${x(163)} 18H${x(333)}`} current={currents[2]} gold={right}/>
    <Wire d={`M${x(333)} 382H${x(163)}`} current={currents[3]} gold={right}/>
    <Wire flow={right?'V2':'V1'} d={`M${x(163)} 382H${x(42)}V234`} current={port} gold={right}/>
    <circle cx={x(42)} cy="200" r="34"/>
    <text x={x(42)} y="208">{right?'V2':'V1'}</text>
    <text x={x(88)} y="147">{+volts.toFixed(1)}V</text>
    {gates.map((on,k)=>{
      const top=k%2===0,far=k>=2
      const y=top?76:324,cx=x(far?333:163),tap=far?264:136
      const diode=forward&&(k===1||k===2)
      const labelX=(right?-1:1)*(far?73:-83)
      const name=diode?'D'+k:'Q'+(forward&&k===3?2:k+(right?5:1))
      const half=diode?18:36
      return <g key={name}>
        <Wire d={`M${cx} ${top?18:tap}V${y-half}`} current={currents[k]} gold={right||diode}/>
        {diode?<><PowerDiode x={cx} y={y} name={name} angle={-90} current={currents[k]}/>
          <text x={cx+labelX} y={y-5}>{name}</text>
          <text className={on?'on':'off'} x={cx+labelX} y={y+28}>{on?'ON':'OFF'}</text></>:
          <Mosfet x={cx} y={y} name={name} on={on} body={body[k]} current={currents[k]} labelX={labelX}/>}
        <Wire d={`M${cx} ${y+half}V${top?tap:382}`} current={currents[k]} gold={right||diode}/>
      </g>
    })}
    <Wire flow={ac} d={`M${x(163)} 136H${x(319)}Q${x(333)} 112 ${x(347)} 136H${x(!forward&&!right?354:430)}`} current={i} gold={right}/>
    <Wire d={`M${x(430)} 264H${x(333)}`} current={i} gold={right}/>
    <Junction x={x(163)} y={136}/><Junction x={x(333)} y={264}/>
    <Junction x={x(163)} y={18}/><Junction x={x(163)} y={382}/>
  </>
}

export function ForwardBoard({op,vin}:{op:Forward,vin:number}){
  const {phase}=usePhase()
  const {q1On:on,d1On:reset,iPri,iReset,iLout}=op.at(phase)
  const stage=on?'Q1 + Q2 ON · D3 同步传能':reset?'D1 + D2 回馈母线 · D4 续流':'磁复位完成 · D4 续流'
  const i=iPri+iReset
  const sec=on?iLout:0
  return <Board title="双管正激 Forward" warning={op.saturationWarning}
    badge={op.saturationWarning?'磁饱和预警':op.vOut.toFixed(1)+' V'} stage={stage}
    guide={forwardGuide(op,phase)}>
    <Bridge forward gates={[on,reset,reset,on]} volts={vin} i={i}/>
    <Transformer pri={i} sec={-sec}/>
    <Output forward conduct={on} rectified={sec} inductor={iLout} load={op.powerOut/op.vOut} vOut={op.vOut}/>
  </Board>
}

export function DabBoard({op,v1,v2,shift}:{shift:number,op:Dab,v1:number,v2:number}){
  const {phase,snapshot}=usePhase()
  const dead=snapshot==='dab-dead'
  const {gates,iLk}=op.at(phase)
  const flow=Math.sign(op.power)
  const secondary=-iLk*op.m*v1/v2
  // At the falling edge only the switching bridge enters dead time.
  // Negative drain-to-source current selects the conducting body diodes.
  const drive=gates.map((on,k)=>on&&!(dead&&(k<4||!shift)))
  const body=gates.map((_,k)=>dead&&(k<4||!shift)&&
    (k<4?iLk:secondary)*[1,-1,-1,1][k%4]<-1e-10)
  const stage=(dead?'死区换流 · ':'')+(flow>0?'正向充电 V1 → V2':flow<0?'反向回馈 V2 → V1':'零移相 · 净功率为零')
  return <Board title="双有源桥 DAB" badge={op.power.toFixed(0)+' W'} stage={stage}
    guide={dabGuide(op,shift,phase,dead,drive,body)}>
    <Bridge body={body.slice(0,4)} gates={drive.slice(0,4)} volts={v1} i={iLk}/>
    <Bridge right body={body.slice(4)} gates={drive.slice(4)} volts={v2} i={secondary}/>
    <Wire d="M354 136a12 12 0 0 1 24 0 a12 12 0 0 1 24 0 a12 12 0 0 1 24 0H430" current={iLk}/>
    <text x="391" y="177">Lk</text>
    <Transformer pri={iLk} sec={secondary}/>
    {flow!==0&&<g data-direction={flow>0?'forward':'reverse'} transform={`translate(500 58) scale(${flow} 1)`}>
      <Wire flow="net-power" d="M-51 0H51" current={Math.abs(op.power)/v1} gold={flow<0}/>
    </g>}
    <text x="500" y="39">P</text>
  </Board>
}

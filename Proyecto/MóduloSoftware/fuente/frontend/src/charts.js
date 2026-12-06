import {init,use} from 'echarts/core';
import {LineChart} from 'echarts/charts';
import {GridComponent,TooltipComponent,DataZoomComponent,ToolboxComponent,AriaComponent,MarkLineComponent} from 'echarts/components';
import {SVGRenderer} from 'echarts/renderers';
import {sensors} from '../../shared/model.js';
import {readingUnit} from '../../shared/telemetry.js';
use([LineChart,GridComponent,TooltipComponent,DataZoomComponent,ToolboxComponent,AriaComponent,MarkLineComponent,SVGRenderer]);
const charts=[];
let mounted=new WeakMap();
export function disposeCharts(){for(const c of charts)c.dispose();charts.length=0;mounted=new WeakMap();}
export function resizeCharts(){for(const c of charts)c.resize();}
export function mountChart(el,rows,keys=['moisture'],{zoom=false,thresholds={},compact=false}={}){
 if(!el)return;
 let existing=mounted.get(el);
 if(!rows.length){existing?.chart.clear();if(existing)existing.signature='';return;}
 const signature=JSON.stringify([rows.map(r=>[r.timestamp,...keys.map(k=>r[k])]),keys,thresholds,document.documentElement.dataset.theme]);
 if(existing?.signature===signature)return existing.chart;
 const style=getComputedStyle(document.documentElement),muted=style.getPropertyValue('--muted').trim(),line=style.getPropertyValue('--line').trim(),surface=style.getPropertyValue('--surface').trim(),text=style.getPropertyValue('--text').trim();
 const chart=existing?.chart||init(el,null,{renderer:'svg'});if(!existing)charts.push(chart);
 mounted.set(el,{chart,signature});
 const active=keys.map(k=>sensors.find(s=>s.key===k)).filter(Boolean);
 chart.setOption({animation:!matchMedia('(prefers-reduced-motion: reduce)').matches,animationDuration:1100,animationDurationUpdate:650,animationEasing:'quarticOut',animationEasingUpdate:'cubicOut',aria:{enabled:true,label:{description:'Serie temporal de mediciones de suelo.'}},
  color:active.map(s=>s.color),grid:{left:compact?40:48,right:active.length>1?62:24,top:active.length>1?42:25,bottom:zoom?64:30},
  tooltip:{trigger:'axis',renderMode:'richText',backgroundColor:surface,borderColor:line,textStyle:{fontSize:10,color:text},axisPointer:{type:'line',lineStyle:{color:muted,type:'dashed'}},valueFormatter:v=>typeof v==='number'?v.toFixed(2):v},
  xAxis:{type:'time',axisLine:{show:false},axisTick:{show:false},axisLabel:{color:muted,fontSize:9,hideOverlap:true,formatter:value=>new Date(value).toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit',timeZone:'America/Lima'})},splitLine:{show:false}},
  yAxis:active.map((s,i)=>({type:'value',name:active.length>1?`${s.short} · ${s.unit}`:s.unit,nameTextStyle:{color:s.color,fontSize:9},scale:true,position:i?'right':'left',offset:0,axisLabel:{color:muted,fontSize:8,formatter:v=>Number(v.toFixed(2))},splitLine:{show:i===0,lineStyle:{color:line,type:'dashed'}},axisLine:{show:false},axisTick:{show:false}})),
  ...(!existing?{dataZoom:zoom?[{type:'inside',filterMode:'none'},{type:'slider',height:15,bottom:12,borderColor:line,backgroundColor:surface,fillerColor:'#439d6f16',handleStyle:{color:'#8aaa91'},textStyle:{color:muted,fontSize:8},showDetail:false}]:[]}:{}),
  series:active.map((s,i)=>({id:s.key,name:`${s.short} (${s.unit})`,type:'line',yAxisIndex:i,data:rows.map(r=>[Date.parse(r.timestamp),readingUnit(r,s.key)===s.unit?r[s.key]:null]),smooth:false,connectNulls:false,symbol:'circle',symbolSize:5,showSymbol:rows.length<8,lineStyle:{width:2.1},areaStyle:active.length===1?{color:{type:'linear',x:0,y:0,x2:0,y2:1,colorStops:[{offset:0,color:s.color+'26'},{offset:1,color:s.color+'00'}]}}:undefined,emphasis:{focus:'series',scale:1.5},animationDelay:i*90,markLine:thresholds[s.key]?{silent:true,symbol:'none',label:{show:false},lineStyle:{color:'#bc9871',type:'dashed',width:1},data:thresholds[s.key].map(yAxis=>({yAxis}))}:undefined}))
 },{notMerge:false,replaceMerge:['series','yAxis']});
 return chart;
}
export function exportChart(){const c=charts[0];if(!c)return null;return c.getDataURL({type:'svg',excludeComponents:['toolbox'],backgroundColor:getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()});}

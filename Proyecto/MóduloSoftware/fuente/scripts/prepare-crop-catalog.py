"""Read the agreed workbook without altering it; export numeric operational criteria."""
import json, re, sys, hashlib
from pathlib import Path
from openpyxl import load_workbook

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv)>1 else root.parent/'outputs/cultivos-peru-20261201/texturas-verificadas/Cultivos_Peru_AllpaTech_CE_Ajustada.xlsx'
wb = load_workbook(source, read_only=True, data_only=True)
rows = list(wb['cultivos'].values)
classes = ['Clay','Silty Clay','Sandy Clay','Clay Loam','Silty Clay Loam','Sandy Clay Loam','Loam','Silty Loam','Sandy Loam','Silt','Loamy Sand','Sand']
audit = json.loads((source.parent/'criterio_ce_aplicado.json').read_text(encoding='utf-8-sig'))
original = {r['id']:r for r in audit['registros']}
def numeric_range(text):
    match = re.search(r'(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)', str(text))
    if not match: raise ValueError(f'Range cannot be parsed: {text}')
    lo, hi = map(float,match.groups())
    if lo>hi: raise ValueError(text)
    return [lo,hi]
crops=[]
for values in rows[1:]:
    r=dict(zip(rows[0],values)); cid=r['id']
    name, scientific=r['cultivo'].split(' — ',1)
    textures=[t.strip() for t in r['textura_suelo'].split(';') if t.strip()]
    if not textures or any(t not in classes for t in textures): raise ValueError((cid,textures))
    ph=numeric_range(r['ph_optimo']); temp=numeric_range(r['temperatura_optima'])
    cc=[r['humedad_suelo_min_pct_cc'],r['humedad_suelo_max_pct_cc']]
    hr=[r['hr_ambiental_min_pct'],r['hr_ambiental_max_pct']]
    if not (0<=ph[0]<=ph[1]<=14 and 0<=cc[0]<=cc[1]<=100 and 0<=hr[0]<=hr[1]<=100): raise ValueError(cid)
    crops.append({'id':cid,'name':name,'scientificName':scientific,'zone':r['zona_agroecologica'],
      'ph':ph,'temperature':temp,'temperatureBasis':'ambient_reference','temperatureContext':r['temperatura_optima'],
      'soilMoistureCC':cc,'ambientHumidity':hr,'ecMin':r['ce_min_ds_m'],'ecMax':r['ce_max_ds_m'],
      'ecOperator':r['ce_operador_max'],'ecMethod':'ECe' if 'ECe' in original[cid]['texto_original'] else 'not_reported',
      'textures':textures,'origin':'catalogo_configurado_usuario','ecPolicy':'mayor_limite_por_decision_usuario'})
if len(crops)!=150 or [c['id'] for c in crops]!=list(range(1,151)): raise ValueError('Expected 150 ordered crops')
output={'version':4,'origin':'catalogo_configurado_usuario','sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'crops':crops}
target=root/'data/crop-criteria.json'
target.write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'crops':len(crops),'textures':sum(len(c['textures']) for c in crops),'target':str(target)},ensure_ascii=False))

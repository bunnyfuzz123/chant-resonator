// Shared, timestamped SoundGen measurements. Empty formant fields stay missing.
export const CHANT_DATA = [
  // {
  //   label: 'Green Tara — Drukmo Gyal',
  //   name: 'GREEN TARA',
  //   file: 'F-Bud-Green_Tara_mantra-Drukmo_Gyal.wav',
  //   audio: 'audio/22050_norm/F-Bud-Green_Tara_mantra-Drukmo_Gyal.wav',
  //   data: 'data/green_tara_timestamped.csv',
  //   color: '#e600ff'
  // },
  // {
  //   label: 'Prajnaparamita',
  //   name: 'PRAJNAPARAMITA',
  //   file: 'F-Bud-Prajnaparamita_Mantra.wav',
  //   audio: 'audio/22050_norm/F-Bud-Prajnaparamita_Mantra.wav',
  //   data: 'data/prajnaparamita_timestamped.csv',
  //   color: '#000dff'
  // },
  // {
  //   label: 'Shakyamuni',
  //   name: 'SHAKYAMUNI',
  //   file: 'F-Bud-Shakyamuni_mantra-v2.wav',
  //   audio: 'audio/22050_norm/F-Bud-Shakyamuni_mantra-v2.wav',
  //   data: 'data/shakyamuni_timestamped.csv',
  //   color: '#00aeb8'
  // },

   // NEW ARCHIVAL CHANTS

  {
    label: 'BKMNGYZ01',
    name: 'BKMNGYZ01',
    id: 'BKMNGYZ01',
    chinese: '不空摩尼供養咒',
    english: 'Amoghamaṇi Offering Mantra',
    file: 'BKMNGYZ01.wav',
    audio: 'audio_new/excerpts/BKMNGYZ01.wav',
    data: 'data/new_chants/BKMNGYZ01_timestamped.csv',
    category: '其他咒語',
    color: '#fff200'
  },

   {
    label: 'ATDZY',
    name: 'ATDZY',
    id: 'ATDZY',
chinese: '安土地真言',
english: 'Mantra for Pacifying the Earth',
    file: 'ATDZY.wav',
    audio: 'audio_new/excerpts/ATDZY.wav',
    data: 'data/new_chants/ATDZY_timestamped.csv',
    category: '其他咒語',
    color: '#ff7043'
  },

  {
    label: 'DBZ0402',
    name: 'DBZ0402',
    id: 'DBZ0402',
chinese: '大悲咒',
english: 'Great Compassion Mantra',

    file: 'DBZ0402.wav',
    audio: 'audio_new/excerpts/DBZ0402.wav',
    data: 'data/new_chants/DBZ0402_timestamped.csv',
    category: '大悲咒',
    color: '#f4a261'
  },
  {
    label: 'DBZFY16',
    name: 'DBZFY16',
    id: 'DBZFY16',
chinese: '十一面觀音咒',
english: 'Eleven-Faced Avalokiteśvara Mantra',
    file: 'DBZFY16.wav',
    audio: 'audio_new/excerpts/DBZFY16.wav',
    category: '大悲咒',
    data: 'data/new_chants/DBZFY16_timestamped.csv',
    color: '#e76f51'
  },
  {
    label: 'JGSPS01',
    name: 'JGSPS01',
    id: 'JGSPS01',
chinese: '金剛手菩薩心咒',
english: 'Vajrapāṇi Heart Mantra',
    file: 'JGSPS01.wav',
    audio: 'audio_new/excerpts/JGSPS01.wav',
    category: '其他咒語',
    data: 'data/new_chants/JGSPS01_timestamped.csv',
    color: '#8e44ad'
  },
  {
    label: 'LZDMZ0602',
    name: 'LZDMZ0602',
    id: 'LZDMZ0602',
chinese: '六字大明咒',
english: 'Six-Syllable Mantra',
    file: 'LZDMZ0602.wav',
    audio: 'audio_new/excerpts/LZDMZ0602.wav',
    data: 'data/new_chants/LZDMZ0602_timestamped.csv',
    category: '六字大明咒',
    color: '#2a9d8f'
  },
  {
    label: 'YSZ10-1',
    name: 'YSZ10-1',
    id: 'YSZ10-1',
chinese: '藥師灌頂真言',
english: 'Medicine Buddha Empowerment Mantra',
    file: 'YSZ10-1.wav',
    audio: 'audio_new/excerpts/YSZ10-1.wav',
    category: '藥師咒',
    data: 'data/new_chants/YSZ10-1_timestamped.csv',
    color: '#457b9d'
  },
  {
    label: 'ZTZ06',
    name: 'ZTZ06',
    id: 'ZTZ06',
chinese: '準提神咒',
english: 'Cundī Mantra',
    file: 'ZTZ06.wav',
    audio: 'audio_new/excerpts/ZTZ06.wav',
    category: '準提咒',
    data: 'data/new_chants/ZTZ06_timestamped.csv',
    color: '#e9c46a'
  },
  {
    label: 'ZTZ07',
    name: 'ZTZ07',
    id: 'ZTZ07',
chinese: '藏調準提咒',
english: 'Tibetan-style Cundī Mantra',
    file: 'ZTZ07.wav',
    audio: 'audio_new/excerpts/ZTZ07.wav',
    category: '準提咒',
    data: 'data/new_chants/ZTZ07_timestamped.csv',
    color: '#6a994e'
  },
  {
    label: 'ZYCFZ01',
    name: 'ZYCFZ01',
    id: 'ZYCFZ01',
chinese: '大圓滿中陰聲聞解脫即成佛咒',
english: 'Dzogchen Bardo Liberation Mantra',
    file: 'ZYCFZ01.wav',
    audio: 'audio_new/excerpts/ZYCFZ01.wav',
    data: 'data/new_chants/ZYCFZ01_timestamped.csv',
    category: '其他咒語',
    color: '#d62828'
  }


];
export async function loadFormantFrames(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load ${url}: ${response.status}`);
  const lines = (await response.text()).trim().split(/\r?\n/);
  const columns = lines.shift().split(',').map(x => x.trim().replace(/^"|"$/g,''));
  const ti=columns.indexOf('time_s'), fi=columns.indexOf('f1_freq'), si=columns.indexOf('f2_freq');
  if ([ti,fi,si].includes(-1)) throw new Error(`Missing SoundGen columns in ${url}`);
  return lines.map(line => {
    const c=line.split(',');
    const value=i => c[i] != null && c[i].trim() !== '' && c[i].trim().toUpperCase() !== 'NA' ? Number(c[i]) : NaN;
    const time=value(ti), f1=value(fi), f2=value(si);
    return {time, f1:Number.isFinite(f1)&&f1>0?f1:null, f2:Number.isFinite(f2)&&f2>0?f2:null};
  }).filter(p=>Number.isFinite(p.time)).sort((a,b)=>a.time-b.time);
}
function indexAt(frames,t) {
  let lo=0,hi=frames.length-1;
  while(lo<hi){const mid=(lo+hi+1)>>1;if(frames[mid].time<=t)lo=mid;else hi=mid-1;}
  return lo;
}
export function formantsAtTime(frames,t,mode='raw') {
  if (!frames.length || !Number.isFinite(t) || t<frames[0].time || t>frames[frames.length-1].time+0.025) return null;
  const i=indexAt(frames,t), p=frames[i];
  if (p.f1==null || p.f2==null) return null;
  if (mode==='raw') return {f1:p.f1,f2:p.f2};
  let sum=0, f1=0,f2=0;
  for(let j=Math.max(0,i-5);j<=Math.min(frames.length-1,i+5);j++) {
    const q=frames[j];
    if(q.f1==null||q.f2==null)continue;
    const dt=Math.abs(q.time-t);
    if(dt>0.12)continue;
    const w=Math.exp(-0.5*(dt/0.05)**2);
    sum+=w;f1+=q.f1*w;f2+=q.f2*w;
  }
  return sum?{f1:f1/sum,f2:f2/sum}:null;
}

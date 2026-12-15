import json,pathlib,re,time,urllib.parse,urllib.request,unicodedata,sys
import mwparserfromhell as mw
path=pathlib.Path('data/articles.json')
items=json.loads(path.read_text())
seen={a["title"] for a in items}
def parse(a):
 rev=a['revisions'][0]
 raw=rev['slots']['main']['content']
 if re.search('存命人物|曖昧さ回避|GFDL|転載|著作権侵害|外部テキスト|CC-BY-NC|性的|殺人|テロ事件|訃報|自殺|性行為|要検証|翻訳中',raw,re.I):return
 parts=[];size=0
 for line in raw.splitlines():
  line=line.strip()
  if re.match(r'^==+\s*(脚注|出典|関連項目|参考文献|外部リンク|注釈)',line):break
  if not line or line.startswith(('|','!','*',';',':','#','{','<','[\u005bFile:','[[ファイル:','[[画像:')) or '。' not in line or len(line)>2200:continue
  line=re.sub(r'<ref\b[^>]*?/>|<ref\b.*?</ref>|<!--.*?-->','',line,flags=re.I)
  line=mw.parse(line).strip_code()
  line=unicodedata.normalize('NFC',re.sub(r'（[、 ]*）|\[\d+\]','',line.strip()))
  if not line.endswith('。') or len(line)<16 or re.search(r'[{}<>|=\[\]]|https?://|要出典|「」|^、|^。|/ref|[\x00-\x1f]|\d+px|thumb|出典|画像:',line):continue
  if any(unicodedata.category(c)[0] in ['M','C'] for c in line):continue
  acc=''
  for sentence in re.split('(?<=。)',line):
   if not sentence:continue
   if size+len(acc)+len(sentence)>1500:break
   if acc and len(acc)+len(sentence)>160 and acc.count('「')==acc.count('」') and acc.count('（')==acc.count('）'):
    parts.append(acc);size+=len(acc);acc=''
   acc+=sentence
  if acc and acc.count('「')==acc.count('」') and acc.count('（')==acc.count('）'):
   parts.append(acc);size+=len(acc)
  if size>=1300 and len(parts)>=7:break
 if size>=1200 and len(parts)>=7:return dict(title=a['title'],rev=rev['revid'],p=parts)
titles=[line.strip().split('\t') for line in open('data/titles.tsv') if line.strip()]
limit=int(sys.argv[1]) if len(sys.argv)>1 else 1000
for i in range(0,len(titles),12):
 if len(items)>=limit:break
 batch={w:k for k,w in titles[i:i+12] if w not in seen}
 if not batch:continue
 q=urllib.parse.urlencode(dict(action='query',prop='revisions',rvprop='ids|content',rvslots='main',titles='|'.join(batch),redirects=1,maxlag=5,format='json',formatversion=2))
 req=urllib.request.Request('https://ja.wikipedia.org/w/api.php?'+q,headers={'User-Agent':'NanafushiGame/1.2 (https://github.com/gllloolllg/7724)'})
 try:
  with urllib.request.urlopen(req,timeout=35) as res:j=json.load(res)
 except Exception as e:
  print(e,flush=True)
  if getattr(e,'code',0) in (403,429):raise
  time.sleep(5);continue
 if 'error' in j:raise ValueError(j['error'])
 for r in j['query'].get('redirects',[]):batch[r['to']]=batch.get(r['from'],'その他')
 for a in j['query']['pages']:
  if len(items)>=limit:break
  if a['ns'] or 'revisions' not in a or a['title'] in seen:continue
  genre=batch.get(a['title'],'その他')
  if genre=='珍しい記事' and sum(x['genre']==genre for x in items)>=70:continue
  item=parse(a)
  if item:
   item['genre']=genre;items.append(item);seen.add(item['title'])
 print(i,len(items),flush=True)
 tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(items,ensure_ascii=False,indent=1));tmp.replace(path)
 time.sleep(1.05)

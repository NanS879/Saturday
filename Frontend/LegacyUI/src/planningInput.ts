// Only explicit duration/energy words are hints. Never infer a concrete start time.
export function planningHints(text:string){
 const numerals:Record<string,number>={'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10}
 const match=text.match(/(\d+(?:\.\d+)?|[一二两三四五六七八九十]+)\s*(小时|分钟)/)
 let totalMinutes:number|undefined
 if(match){const word=match[1],parts=word.split('十'),n=/^\d/.test(word)?Number(word):parts.length===2?(numerals[parts[0]]??1)*10+(numerals[parts[1]]??0):numerals[word];if(Number.isFinite(n)&&n>0)totalMinutes=n*(match[2]==='小时'?60:1)}
 const energy=/精力一般/.test(text)?'medium' as const:/精力(?:低|较低)|疲惫|很累/.test(text)?'low' as const:/精力(?:充足|很好)/.test(text)?'high' as const:undefined
 return {...(totalMinutes!==undefined?{totalMinutes}:{}),...(energy?{energy}:{})}
}

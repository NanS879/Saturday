(async()=>{
const timeout=new AbortController();
        const timer=setTimeout(()=>timeout.abort(),20000);
        try {
          const now=new Date();
          const termStart=now.getMonth()>=8?new Date(now.getFullYear(),8,1):now.getMonth()<2?new Date(now.getFullYear()-1,8,1):new Date(now.getFullYear(),2,1);
          const termEnd=termStart.getMonth()===8?new Date(termStart.getFullYear()+1,2,1):new Date(termStart.getFullYear(),8,1);
          const parseDate=value=>{
            if(value==null||value==='')return NaN;
            if(typeof value==='number')return value<1e11?value*1000:value;
            const raw=String(value).trim();
            if(/^\d{10,13}$/.test(raw)){const number=Number(raw);return raw.length===10?number*1000:number;}
            return Date.parse(raw.replace(/[年月]/g,'-').replace(/日/g,'').replace(/\./g,'-'));
          };
          const get=path=>fetch(path,{credentials:'same-origin',signal:timeout.signal,headers:{Accept:'application/json'}});
          if(location.origin!=='https://courses.cuc.edu.cn')return {error:'来源已改变，停止读取。'};
          const response=await get('/api/todos');
          if(!response.ok)return {error:response.status===401||response.status===403?'登录状态已失效，请重新登录。':'畅课待办读取失败（'+response.status+'）。',loginRequired:response.status===401||response.status===403};
          const data=await response.json();
          if(!Array.isArray(data.todo_list))return {error:'畅课暂未返回待办事项，请确认已进入首页后重试。'};
          const list=data.todo_list.filter(item=>['homework','assignment'].includes(String(item.type??item.activity_type??'').toLowerCase()));
          const names=new Map();
          for(const link of document.querySelectorAll('a[href*="/course/"]')){
            const id=link.href?.match(/\/course\/(\d+)/)?.[1];
            const name=(link.textContent??'').trim();
            if(id&&name)names.set(id,name);
          }
          let partial=false;
          const missing=new Set(list.filter(item=>!String(item.course_name??item.course?.name??'').trim()).map(item=>String(item.course_id??item.course?.id??'')).filter(Boolean));
          if(missing.size){
            try{
              const path='/api/my-courses?conditions='+encodeURIComponent(JSON.stringify({status:'ongoing'}));
              const seen=new Set();
              for(let page=1;page<=5;page++){
                const coursesResponse=await get(path+'&page='+page+'&page_size=100');
                if(!coursesResponse.ok){partial=true;break;}
                const body=await coursesResponse.json();
                if(!Array.isArray(body.courses)||!body.courses.length)break;
                const signature=body.courses.map(course=>String(course.id??'')).join('|');
                if(seen.has(signature))break;
                seen.add(signature);
                for(const course of body.courses){
                  const id=String(course.id??'');
                  const name=String(course.name??course.title??'').trim();
                  if(id&&name)names.set(id,name);
                }
                if([...missing].every(id=>names.has(id)))break;
                const pages=Number(body.pages??body.total_pages);
                if(Number.isFinite(pages)&&page>=pages)break;
                if(page===5)partial=true;
              }
            }catch(_){partial=true;}
          }
          const unresolved=[...missing].filter(id=>!names.has(id));
          await Promise.all(unresolved.map(async id=>{
            try{
              const detailResponse=await get('/api/courses/'+encodeURIComponent(id));
              if(!detailResponse.ok)return;
              const body=await detailResponse.json();
              const course=body.course??body;
              const name=String(course.name??course.title??'').trim();
              if(name)names.set(id,name);
            }catch(_){partial=true;}
          }));
          if([...missing].some(id=>!names.has(id)))partial=true;
          const items=list.map(item=>{
            const courseId=String(item.course_id??item.course?.id??'');
            const course=[item.course_name,item.course?.name,names.get(courseId)].map(value=>String(value??'').trim()).find(Boolean)??'';
            const done=item.is_completed===true||item.completed===true||item.submitted===true;
            return {...item,courseId,id:String(item.id??'').slice(0,100),title:String(item.title??item.name??'').trim().slice(0,180),course:course.slice(0,100),type:'homework',status:done?'已提交':String(item.status??'待核对').slice(0,60),dueRaw:String(item.due_at??item.deadline??item.end_at??item.end_time??'').slice(0,100),description:String(item.description??'').slice(0,400)};
          }).filter(item=>item.id&&item.title);
          return {items,total:items.length,partial};
        }catch(error){return {error:error?.name==='AbortError'?'畅课响应较慢，请稍后重试。':'暂时无法读取畅课待办，请检查登录状态。'};}
        finally{clearTimeout(timer);}
})()

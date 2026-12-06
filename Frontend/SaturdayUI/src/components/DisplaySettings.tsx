import { displayPercent } from '../displaySettings'
import { readPreferences, savePreference, usePreferences } from '../preferences'
import './display-settings.css'

export default function DisplaySettings() {
  const preferences = usePreferences()
  return <section className="display-settings" aria-label="界面与字体大小">
    {([{ key: '界面大小', min: 80, max: 130, hint: '整体放大或缩小面板、按钮与图标' }, { key: '字体大小', min: 85, max: 140, hint: '单独调整文字大小，不改变图标大小' }] as const).map(item => {
      const value = displayPercent(preferences[item.key], item.min, item.max)
      return <div className="display-setting" key={item.key}>
        <div className="display-setting-title"><label htmlFor={`display-${item.key}`}>{item.key}</label><output htmlFor={`display-${item.key}`}>{value}%</output></div>
        <p>{item.hint}</p>
        <div className="display-slider"><button type="button" disabled={value <= item.min} aria-label={`减小${item.key}`} onClick={() => savePreference(item.key, `${value - 5}%`)}>−</button><input id={`display-${item.key}`} aria-label={item.key} type="range" min={item.min} max={item.max} step={5} value={value} onChange={event => savePreference(item.key, `${event.target.value}%`)} /><button type="button" disabled={value >= item.max} aria-label={`增大${item.key}`} onClick={() => savePreference(item.key, `${value + 5}%`)}>+</button></div>
        <div className="display-range"><span>{item.min}%</span><span>{item.max}%</span></div>
      </div>
    })}
    <div className="display-preview"><strong>星期六，让项目更从容</strong><p>任务、计划和成果，一目了然。</p></div>
    <div className="display-setting-footer"><span role="status">即时生效，自动保存在本机</span><button type="button" onClick={() => { if (readPreferences()['界面大小'] !== '100%') savePreference('界面大小', '100%'); savePreference('字体大小', '100%') }}>恢复默认大小</button></div>
  </section>
}

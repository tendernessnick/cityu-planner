import {
  Waves,
  Database,
  CalendarDays,
  GraduationCap,
  ShieldCheck,
  BookOpen,
  ArrowUpFromLine,
} from 'lucide-react'
import { aimURL, catalogueURL, type Programme } from '../domain/model'
import { calendarURL } from '../domain/academicCalendar'
import { External, Modal } from './common'
import { annualSummary, goalName } from '../domain/annual'
import type { useAppearance } from './Harbour'
export function Help({
  appearance,
  programme: p,
  onClose,
  onImport,
  onErase,
}: {
  appearance: ReturnType<typeof useAppearance>
  programme?: Programme
  onClose: () => void
  onImport: () => void
  onErase: () => void
}) {
  const goals = p ? annualSummary(p, []).groups : []
  return (
    <Modal
      title="使用说明"
      subtitle="模拟选课不会占用名额，正式注册请前往 AIMS。"
      onClose={onClose}
      footer={
        <>
          <External href={aimURL}>打开城大服务站</External>
          <button className="primary" onClick={onImport}>
            <ArrowUpFromLine size={17} />
            导入课程
          </button>
        </>
      }
    >
      <div className="help-content">
        <ol className="quick-start">
          <li>
            <b>选择专业</b>
            <span>按在读代码选专业，核对入学年、分流和学期。</span>
          </li>
          <li>
            <b>安排班次</b>
            <span>展开课程点“加入”，或用自动排班比较方案。跨学期改选时先移除原班次。</span>
          </li>
          <li>
            <b>核对学分并保存</b>
            <span>
              主页显示 A、B 和暑期的学分进度，点分组找课，点总数看学年明细。保存后到“我的方案”导出。
            </span>
          </li>
        </ol>
        <div className="appearance-set" role="group" aria-label="网页显示设置">
          <button
            type="button"
            role="switch"
            className="visual-switch"
            aria-label="动态海港"
            aria-checked={appearance.animate}
            disabled={appearance.reduced}
            onClick={() => appearance.setOption('motion', !appearance.settings.motion)}
          >
            <Waves size={17} />
            <span>动态海港</span>
            <i />
          </button>
          <button
            type="button"
            role="switch"
            className="visual-switch cursor-option"
            aria-label="海鸥光标"
            aria-checked={appearance.settings.gull}
            onClick={() => appearance.setOption('gull', !appearance.settings.gull)}
          >
            <span aria-hidden="true" className="gull-miniature" />
            <span>海鸥光标</span>
            <i />
          </button>
          {appearance.reduced && <small>系统已启用减少动态效果，背景保持静止。</small>}
        </div>
        <div className="guide-more">
          <details className="guide-topic" open>
            <summary>学分进度怎么算？</summary>
            <p>
              只合计相同在读身份的当前学年草稿，按课号去重，主课与零学分配套班只计一次。尚未载入的备选方案不计入。
            </p>
            <p>
              {!p
                ? '选定专业后，示例会换成你自己的学年进度。'
                : goals.length
                  ? p.name +
                    '的分组目标为' +
                    goals.map((g) => goalName(g.name) + ' ' + g.target + ' 学分').join('、') +
                    '。'
                  : '当前专业的具体要求请打开“培养方案”核对。'}
              多修某一组不会抵扣其他组，额外开放课也不会自动计入学位要求。
            </p>
            <p>
              进度以本学年草稿对照培养方案，不含其他学年成绩和获批豁免。分流、先修和子组条件需另行核对，毕业资格请查
              DegreeWorks。
            </p>
          </details>
          <section>
            <h3>
              <GraduationCap />
              选择你在读的硕士专业
            </h3>
            <p>
              按录取通知或 AIMS
              记录确认授课型硕士专业、入学年份、院系和专业代码。同名项目请检查院系与方向。招生编号只用于查找，注册时用在读代码。
            </p>
            <p>
              选定后自动读取该专业、该学期的班次。通过专业旁的设置可以填写 Stream 和
              Major。额外开放课能否计入学位，请向专业办公室确认。
            </p>
            <External href={p?.url || catalogueURL}>
              {p ? '查看当前专业的校方资料' : '查看学校培养方案目录'}
            </External>
          </section>
          <section>
            <h3>
              <CalendarDays />
              排课并保存
            </h3>
            <p>
              周视图按周一至周日排列，周次取周一所在教学周。2026/27 学年，日期跨度达 15
              天的常规班默认跳过校历假期与非教学日。短期班保留原表，补课和特殊安排请向院系确认。其他学年未套用这份校历。
            </p>
            <External href={calendarURL}>核对城大校历</External>
            <p>
              展开课程，选中一个班次，课表会立即更新。同一门课可以换班，实验或辅导班可与主课同时保留。点课表色块查看地点、教师、日期、限制与名额时间。
            </p>
            <p>
              也可以点击“自动排班”，勾选想修的课，按余位、网选和上课偏好比较组合。零学分配套班需单独核对。查看“学年安排”可以汇总三个学期的草稿。
            </p>
            <p>
              选择“保存方案”检查冲突和先修条件。保存后可在“我的方案”导出图片、日历、CSV 或复制
              CRN。正式注册仍须在 AIMS 完成。
            </p>
          </section>
          <section>
            <h3>
              <BookOpen />
              跨学期选课
            </h3>
            <p>
              同一专业、注册代码、分流和主修的学年草稿共用选课记录。已经在 A、B
              或暑期选过的课号，其他学期会显示来源并阻止重复加入。想换学期，先在原学期移除该课的所有班次。同学期仍可换班、加辅导班或实验班。
            </p>
            <p>
              保存的备选方案不占用课号，载入时重新检查。如果院系要求同一项目跨期连续注册，请按 AIMS
              办理。本工具按同课号只安排一期，不用于判断毕业资格。
            </p>
          </section>
          <section>
            <h3>
              <Database />
              需要更新余位时
            </h3>
            <ol>
              <li>
                在城大服务站打开 AIMS。在右上角 Find a Page 搜索 <b>Master Class Schedule</b>
                ，点击同名结果。
              </li>
              <li>
                选择学期，点 Submit Term。Level 选择 <b>Postgraduate Degree</b>。可按 Subject 缩小范围，点
                Search Class。
              </li>
              <li>
                点具体课号，确认页面有 <b>CRN、Section、Date、Day、Time、Avail、Cap</b>
                。总表的余位是课程合计，不能当作某班余位。
              </li>
              <li>
                在课程详情页全选并复制，回到同一学期的“导入数据”，粘贴后点“识别课程”。核对更新数量和专业限制后确认。也可按模板批量导入。
              </li>
            </ol>
            <p>
              M、T、W、R、F、S、U 分别代表周一至周日。Full 表示已满，WEB 为 N
              表示不能直接网选，缺少时间的班次请到列表查看。
            </p>
          </section>
          <section>
            <h3>
              <BookOpen />
              数据范围
            </h3>
            <p>
              学校 2026/27 硕士培养方案及 AIMS 课表快照按专业提供，余位以班次详情所示的香港时间为准。2027/28
              招生项目只用于检索，未公布的课表不会沿用上一届。
            </p>
          </section>
          <section>
            <h3>
              <ShieldCheck />
              保存在你的设备上
            </h3>
            <p>
              这是独立的模拟工具。不会访问你的学号、成绩或密码，也不会代抢或提交选课。清除浏览器站点数据会丢失个人方案，建议先导出。
            </p>
            <button className="text-btn danger" onClick={onErase}>
              清除本机方案与导入数据
            </button>
          </section>
        </div>
      </div>
    </Modal>
  )
}

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { 
  FileText, 
  Download, 
  Wand2, 
  Save, 
  Eye, 
  RefreshCw,
  Lightbulb,
  CheckCircle,
  User,
  FileCheck,
  History,
  Plus
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { Header } from "@/components/Header";
import { getDraftReferenceSources, readDraftTexts, type DraftReferenceSource, type DraftTexts } from "@/lib/application-draft";

interface GeneratedSection {
  text: string;
  sources: DraftReferenceSource[];
  suggestions: string[];
}

interface ApplicationData extends Partial<DraftTexts> {
  id: string;
  title: string;
  updated_at: string;
}

const DocumentGenerator = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = loading || generating || saving;
  const [applications, setApplications] = useState<ApplicationData[]>([]);
  const [currentApp, setCurrentApp] = useState<ApplicationData | null>(null);
  
  // 编辑器状态
  const [activeTab, setActiveTab] = useState("personal_statement");
  const [rightPanel, setRightPanel] = useState("sources");
  const [selectedText, setSelectedText] = useState("");
  
  // 用户描述输入
  const [personalDescription, setPersonalDescription] = useState("");
  const [resumeDescription, setResumeDescription] = useState("");
  const [researchDescription, setResearchDescription] = useState("");
  
  // 文档内容和参考资料
  const [personalStatement, setPersonalStatement] = useState<GeneratedSection>({
    text: "",
    sources: [],
    suggestions: []
  });
  const [resume, setResume] = useState<GeneratedSection>({
    text: "",
    sources: [],
    suggestions: []
  });
  const [researchPlan, setResearchPlan] = useState<GeneratedSection>({
    text: "",
    sources: [],
    suggestions: []
  });

  useEffect(() => {
    if (user) {
      fetchApplications();
    }
  }, [user]);

  const fetchApplications = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('applications')
        .select('*')
        .order('updated_at', { ascending: false });
      
      if (error) throw error;
      setApplications(data || []);
      if (data && data.length > 0) {
        selectApplication(data[0]);
      }
    } catch (error: any) {
      toast({
        title: "获取申请材料失败",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const selectApplication = (app: ApplicationData) => {
    const draft = readDraftTexts(app);
    setCurrentApp(app);
    setPersonalStatement({ text: draft.personal_statement, sources: [], suggestions: [] });
    setResume({ text: draft.resume_content, sources: [], suggestions: [] });
    setResearchPlan({ text: draft.research_plan, sources: [], suggestions: [] });
    setPersonalDescription("");
    setResumeDescription("");
    setResearchDescription("");
  };

  const editorDraft = (): DraftTexts => ({
    personal_statement: personalStatement.text,
    resume_content: resume.text,
    research_plan: researchPlan.text,
  });

  const generateDocument = async (type: 'personal_statement' | 'resume' | 'research_plan') => {
    if (busy) return;
    setGenerating(true);
    try {
      // 获取用户的相关数据作为生成依据
      const [profileData, transcriptsData, preferencesData] = await Promise.all([
        supabase.from('profiles').select('*').eq('user_id', user?.id).single(),
        supabase.from('transcripts').select('*, grades(*)').eq('user_id', user?.id),
        supabase.from('user_preferences').select('*').eq('user_id', user?.id).single()
      ]);

      const sources = getDraftReferenceSources({
        profile: profileData.data,
        transcripts: transcriptsData.data,
      });

      const prompt = buildPrompt(type, {
        profile: profileData.data,
        transcripts: transcriptsData.data,
        preferences: preferencesData.data
      });

      const { data, error } = await supabase.functions.invoke('generate-document', {
        body: { 
          prompt,
          type,
          userId: user?.id,
          sources: sources
        }
      });

      if (error) throw error;

      // The service returns document text, not evidence links or quality scores.
      // These are general manual-review prompts, not model assessments.
      const updatedSection: GeneratedSection = {
        text: data.content || data,
        sources,
        suggestions: [
          "核对每项经历、奖项和研究贡献是否真实准确",
          "检查与目标项目的相关性及格式要求",
          "确认所有成绩、日期、姓名和机构名称",
        ],
      };

      if (type === 'personal_statement') {
        setPersonalStatement(updatedSection);
      } else if (type === 'resume') {
        setResume(updatedSection);
      } else if (type === 'research_plan') {
        setResearchPlan(updatedSection);
      }

      // 保存到数据库
      if (currentApp) {
        const field = type === "resume" ? "resume_content" : type;
        await persistDraft(currentApp.id, { ...editorDraft(), [field]: updatedSection.text });
      }

      toast({
        title: "文档生成成功",
        description: "已生成文书草稿，请人工核对内容、参考资料和申请要求",
      });
    } catch (error: any) {
      console.error('生成文档失败:', error);
      toast({
        title: "生成失败",
        description: error.message || "请稍后重试",
        variant: "destructive",
      });
    } finally {
      setGenerating(false);
    }
  };

  const buildPrompt = (type: string, userData: any) => {
    const { profile, transcripts, preferences } = userData;
    
    // 获取对应的用户描述
    let userDescription = "";
    if (type === 'personal_statement') {
      userDescription = personalDescription;
    } else if (type === 'resume') {
      userDescription = resumeDescription;
    } else if (type === 'research_plan') {
      userDescription = researchDescription;
    }
    
    let basePrompt = "";
    if (type === 'personal_statement') {
      basePrompt = `请为一位中国学生生成个人陈述(Personal Statement)。

学生信息：
- 姓名：${profile?.full_name || '未设置'}
- 专业：${profile?.major || '未设置'}
- 目标学位：${profile?.target_degree || '未设置'}
- 目标国家：${preferences?.target_countries?.join(', ') || '未设置'}
- 目标专业：${preferences?.preferred_fields?.join(', ') || '未设置'}
- GPA：${transcripts?.[0]?.weighted_gpa || '未设置'}

${userDescription ? `学生自述：\n${userDescription}\n` : ''}

要求：
1. 内容要具体、有说服力，突出学术背景和研究兴趣
2. 语言要流畅、专业，符合英文学术写作规范
3. 突出学生的优势和潜力，展现个人特色
4. 字数控制在800-1000字
5. 结构清晰：开头引入、学术背景、研究兴趣、选择理由、未来规划、结尾总结
${userDescription ? '6. 请根据学生自述的内容进行个性化撰写' : ''}`;
    } else if (type === 'resume') {
      basePrompt = `请为一位中国学生生成英文简历(Resume/CV)。

学生信息同上。

${userDescription ? `学生自述：\n${userDescription}\n` : ''}

要求：
1. 使用专业的简历格式
2. 包含：联系信息、教育背景、研究经历、项目经历、技能、获奖等部分
3. 突出学术成就和研究能力
4. 适合${profile?.target_degree || '研究生'}申请使用
${userDescription ? '5. 请根据学生自述的经历和技能进行个性化撰写' : ''}`;
    } else if (type === 'research_plan') {
      basePrompt = `请为一位中国学生生成研究计划(Research Plan)。

学生信息同上。

${userDescription ? `学生自述：\n${userDescription}\n` : ''}

要求：
1. 包含研究背景、研究问题、研究方法、预期成果等部分
2. 体现学术水平和研究思维
3. 与申请专业高度相关
4. 字数控制在1000-1500字
${userDescription ? '5. 请根据学生自述的研究兴趣和想法进行个性化撰写' : ''}`;
    }
    
    return basePrompt;
  };

  const persistDraft = async (id: string, draft: DraftTexts) => {
    const persisted = { ...draft, updated_at: new Date().toISOString() };
    const { error } = await supabase.from("applications").update(persisted).eq("id", id);
    if (error) throw error;
    setApplications(previous => previous.map(app => app.id === id ? { ...app, ...persisted } : app));
  };

  const saveApplication = async () => {
    if (!currentApp || busy) return;
    setSaving(true);

    try {
      await persistDraft(currentApp.id, editorDraft());
    } catch (error: any) {
      toast({
        title: "保存失败",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const createNewApplication = async () => {
    if (busy) return;
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('applications')
        .insert({
          user_id: user?.id,
          title: `申请材料包 ${new Date().toLocaleDateString()}`
        })
        .select()
        .single();
      
      if (error) throw error;
      
      setApplications(previous => [data, ...previous]);
      selectApplication(data);

      toast({
        title: "创建成功",
        description: "新的申请材料包已创建",
      });
    } catch (error: any) {
      toast({
        title: "创建失败",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const renderSourcesPanel = () => {
    const currentSection = activeTab === 'personal_statement' ? personalStatement :
                          activeTab === 'resume' ? resume : researchPlan;
    
    return (
      <div className="space-y-4">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <FileCheck className="h-4 w-4" />
          参考资料（待人工核对）
        </h3>
        {currentSection.sources.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <FileText className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p className="text-sm">暂无来源信息</p>
            <p className="text-xs">当前没有可显示的参考资料；生成结果不代表事实已核实</p>
          </div>
        ) : (
          currentSection.sources.map((source) => (
            <Card key={source.id} className="p-3 bg-muted/30">
              <div className="flex items-start justify-between mb-2">
                <Badge variant="outline" className="text-xs">
                  {source.type === 'profile' ? '个人信息' : '成绩信息'}
                </Badge>
                <span className="text-xs text-muted-foreground">未核实引用</span>
              </div>
              <p className="text-xs text-muted-foreground">{source.content}</p>
            </Card>
          ))
        )}
      </div>
    );
  };

  const renderSuggestionsPanel = () => {
    const currentSection = activeTab === 'personal_statement' ? personalStatement :
                          activeTab === 'resume' ? resume : researchPlan;
    
    return (
      <div className="space-y-4">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <Lightbulb className="h-4 w-4" />
          通用自查建议
        </h3>
        {currentSection.suggestions.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Lightbulb className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p className="text-sm">暂无通用自查建议</p>
            <p className="text-xs">生成后将提供通用自查提示，不代表自动评审</p>
          </div>
        ) : (
          <div className="space-y-3">
            {currentSection.suggestions.map((suggestion, index) => (
              <Card key={index} className="p-3 bg-blue-50/50 dark:bg-blue-950/20 border-blue-200/50">
                <div className="flex items-start gap-2">
                  <Lightbulb className="h-4 w-4 text-blue-500 mt-0.5 flex-shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm">{suggestion}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderScorePanel = () => (
    <div className="space-y-4">
      <h3 className="font-semibold text-sm flex items-center gap-2">
        <CheckCircle className="h-4 w-4" />
        质量核对
      </h3>
      <div className="text-center py-8 text-muted-foreground">
        <p className="text-sm">暂无自动质量评分</p>
        <p className="text-xs mt-2">生成接口仅提供文书草稿，未评估覆盖率、流畅度、独特性或连贯性。请依据目标项目要求人工核对。</p>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="max-w-7xl mx-auto p-8">
          <div className="flex items-center justify-center h-64">
            <RefreshCw className="h-8 w-8 animate-spin text-primary" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="max-w-7xl mx-auto p-6">
        {/* 页面头部 */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-3xl font-bold text-foreground mb-2 flex items-center gap-2">
              <FileText className="h-8 w-8 text-primary" />
              我的申请包
            </h1>
            <p className="text-muted-foreground">
              生成与编辑留学申请草稿，提供参考资料和人工核对提示
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button variant="outline" onClick={createNewApplication} disabled={busy}>
              <Plus className="mr-2 h-4 w-4" />
              新建申请包
            </Button>
            <Button onClick={saveApplication} disabled={!currentApp || busy}>
              <Save className="mr-2 h-4 w-4" />
              保存
            </Button>
          </div>
        </div>

        {/* 申请包选择器 */}
        {applications.length > 0 && (
          <Card className="mb-6">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">选择申请包</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex gap-2 flex-wrap">
                {applications.map((app) => (
                  <Button
                    key={app.id}
                    variant={currentApp?.id === app.id ? "default" : "outline"}
                    size="sm"
                    disabled={busy || currentApp?.id === app.id}
                    onClick={() => selectApplication(app)}
                  >
                    {app.title}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* 主编辑器布局 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 左侧：文档编辑器 */}
          <div className="lg:col-span-2">
            <Card className="h-full">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">文档编辑器</CardTitle>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => generateDocument(activeTab as any)}
                      disabled={busy}
                    >
                      {generating ? (
                        <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Wand2 className="mr-2 h-4 w-4" />
                      )}
                      AI生成
                    </Button>
                  </div>
                </div>
                <div className="bg-gradient-to-r from-blue-50 to-purple-50 dark:from-blue-950/20 dark:to-purple-950/20 p-3 rounded-lg border">
                  <p className="text-sm text-muted-foreground mb-2">💡 智能编辑器特色：</p>
                  <div className="grid grid-cols-3 gap-4 text-xs">
                    <div className="flex items-center gap-2">
                      <FileCheck className="h-3 w-3 text-blue-500" />
                      <span>参考资料</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Lightbulb className="h-3 w-3 text-yellow-500" />
                      <span>通用自查建议</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle className="h-3 w-3 text-green-500" />
                      <span>质量核对</span>
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <Tabs value={activeTab} onValueChange={setActiveTab}>
                  <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="personal_statement">个人陈述</TabsTrigger>
                    <TabsTrigger value="resume">简历</TabsTrigger>
                    <TabsTrigger value="research_plan">研究计划</TabsTrigger>
                  </TabsList>
                  
                  <TabsContent value="personal_statement" className="mt-4">
                    <div className="space-y-4">
                      <div>
                        <Label htmlFor="personal-description" className="text-sm font-medium">
                          个人情况描述 <span className="text-muted-foreground">(帮助AI更好地了解您)</span>
                        </Label>
                        <Textarea
                          id="personal-description"
                          placeholder="请简单描述您的学术背景、研究兴趣、个人经历等，例如：
• 本科专业和主要课程
• 参与过的研究项目或实习经历  
• 对申请专业的兴趣和理解
• 个人特色和优势
• 未来职业规划等"
                          value={personalDescription}
                          onChange={(e) => setPersonalDescription(e.target.value)}
                          className="min-h-[120px] resize-none text-sm"
                        />
                      </div>
                      <Separator />
                      <div>
                        <Label htmlFor="personal-statement" className="text-sm font-medium">
                          个人陈述正文
                        </Label>
                        <Textarea
                          id="personal-statement"
                          disabled={generating}
                          placeholder="在此编辑个人陈述...

提示：一份优秀的个人陈述应包含：
• 引人入胜的开头
• 学术背景和成就
• 研究兴趣和经历  
• 选择该项目的原因
• 未来职业规划
• 有力的结尾"
                          value={personalStatement.text}
                          onChange={(e) => setPersonalStatement(prev => ({ ...prev, text: e.target.value }))}
                          className="min-h-[400px] resize-none font-mono text-sm leading-relaxed"
                        />
                      </div>
                    </div>
                  </TabsContent>
                  
                  <TabsContent value="resume" className="mt-4">
                    <div className="space-y-4">
                      <div>
                        <Label htmlFor="resume-description" className="text-sm font-medium">
                          简历相关信息描述 <span className="text-muted-foreground">(帮助AI生成更准确的简历)</span>
                        </Label>
                        <Textarea
                          id="resume-description"
                          placeholder="请描述您的教育背景、工作经历、技能特长等，例如：
• 教育经历 (学校、专业、成绩、主要课程等)
• 研究经历 (参与的项目、担任的角色、取得的成果)
• 工作/实习经历 (公司、职位、主要工作内容)
• 技能特长 (编程语言、软件工具、语言能力等)
• 获奖情况、发表论文、专利等"
                          value={resumeDescription}
                          onChange={(e) => setResumeDescription(e.target.value)}
                          className="min-h-[120px] resize-none text-sm"
                        />
                      </div>
                      <Separator />
                      <div>
                        <Label htmlFor="resume-content" className="text-sm font-medium">
                          简历正文
                        </Label>
                        <Textarea
                          id="resume-content"
                          disabled={generating}
                          placeholder="在此编辑简历内容...

建议包含以下部分：
• Contact Information
• Education  
• Research Experience
• Work Experience
• Publications
• Awards and Honors
• Skills
• Projects"
                          value={resume.text}
                          onChange={(e) => setResume(prev => ({ ...prev, text: e.target.value }))}
                          className="min-h-[400px] resize-none font-mono text-sm leading-relaxed"
                        />
                      </div>
                    </div>
                  </TabsContent>
                  
                  <TabsContent value="research_plan" className="mt-4">
                    <div className="space-y-4">
                      <div>
                        <Label htmlFor="research-description" className="text-sm font-medium">
                          研究方向描述 <span className="text-muted-foreground">(帮助AI制定研究计划)</span>
                        </Label>
                        <Textarea
                          id="research-description"
                          placeholder="请描述您的研究兴趣和想法，例如：
• 感兴趣的研究领域和方向
• 已了解的相关研究现状
• 希望解决的问题或探索的课题
• 研究方法的初步想法
• 预期的研究成果和应用价值
• 与导师或实验室的匹配度"
                          value={researchDescription}
                          onChange={(e) => setResearchDescription(e.target.value)}
                          className="min-h-[120px] resize-none text-sm"
                        />
                      </div>
                      <Separator />
                      <div>
                        <Label htmlFor="research-plan" className="text-sm font-medium">
                          研究计划正文
                        </Label>
                        <Textarea
                          id="research-plan"
                          disabled={generating}
                          placeholder="在此编辑研究计划...

研究计划应包含：
• Research Background and Motivation
• Literature Review  
• Research Questions and Objectives
• Methodology
• Expected Contributions
• Timeline
• Conclusion"
                          value={researchPlan.text}
                          onChange={(e) => setResearchPlan(prev => ({ ...prev, text: e.target.value }))}
                          className="min-h-[400px] resize-none font-mono text-sm leading-relaxed"
                        />
                      </div>
                    </div>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>

          {/* 右侧：辅助面板 */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">辅助工具</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <Tabs value={rightPanel} onValueChange={setRightPanel}>
                  <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="sources" className="text-xs">来源</TabsTrigger>
                    <TabsTrigger value="suggestions" className="text-xs">建议</TabsTrigger>
                    <TabsTrigger value="score" className="text-xs">核对</TabsTrigger>
                  </TabsList>
                  
                  <TabsContent value="sources" className="mt-4">
                    {renderSourcesPanel()}
                  </TabsContent>
                  
                  <TabsContent value="suggestions" className="mt-4">
                    {renderSuggestionsPanel()}
                  </TabsContent>
                  
                  <TabsContent value="score" className="mt-4">
                    {renderScorePanel()}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>

            {/* 快速操作 */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">快速操作</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Button variant="outline" size="sm" className="w-full justify-start">
                  <Download className="mr-2 h-4 w-4" />
                  导出PDF
                </Button>
                <Button variant="outline" size="sm" className="w-full justify-start">
                  <Eye className="mr-2 h-4 w-4" />
                  预览效果
                </Button>
                <Button variant="outline" size="sm" className="w-full justify-start">
                  <History className="mr-2 h-4 w-4" />
                  版本历史
                </Button>
                <Separator className="my-2" />
                <Button variant="ghost" size="sm" className="w-full justify-start text-muted-foreground">
                  <User className="mr-2 h-4 w-4" />
                  人工润色 (即将推出)
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* 底部提示 */}
        <div className="mt-8 p-4 bg-gradient-to-r from-blue-50 to-purple-50 dark:from-blue-950/20 dark:to-purple-950/20 rounded-lg border">
          <div className="flex items-start gap-3">
            <Lightbulb className="h-5 w-5 text-blue-500 mt-0.5" />
            <div>
              <h3 className="font-semibold text-sm mb-1">使用技巧</h3>
              <ul className="text-sm text-muted-foreground space-y-1">
                <li>• 右侧"来源"展示供人工核对的参考资料，不代表逐句引用已核实</li>
                <li>• 使用"通用自查建议"检查事实和申请要求</li>
                <li>• 目前未提供自动质量评分，请人工检查文书</li>
                <li>• 记住随时保存您的修改，避免丢失重要内容</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DocumentGenerator;
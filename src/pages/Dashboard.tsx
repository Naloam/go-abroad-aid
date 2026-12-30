import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Link } from "react-router-dom";
import { 
  Calculator, 
  School, 
  FileText, 
  User, 
  TrendingUp,
  BookOpen,
  Target,
  Award
} from "lucide-react";
import { Header } from "@/components/Header";
import { summarizeDashboard, type DashboardStats } from "@/lib/dashboard-stats";

const Dashboard = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const [loaded, setLoaded] = useState<{ userId: string; stats: DashboardStats } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    setLoaded(null);
    const fetchStats = async () => {
      try {
        const [transcriptsRes, applicationsRes] = await Promise.all([
          supabase.from('transcripts')
            .select('name, weighted_gpa, total_credits, gpa_scale', { count: 'exact' })
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .limit(1),
          supabase.from('applications').select('id', { count: 'exact', head: true }).eq('user_id', userId),
        ]);
        if (active) setLoaded({ userId, stats: summarizeDashboard(transcriptsRes, applicationsRes) });
      } catch {
        if (active) setLoaded({
          userId,
          stats: summarizeDashboard({ data: null, count: null, error: true }, { count: null, error: true }),
        });
      }
    };
    void fetchStats();
    return () => { active = false; };
  }, [userId]);

  const stats = loaded?.userId === userId ? loaded?.stats : null;

  if (!stats) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="container mx-auto px-4 py-8">
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container mx-auto px-4 py-8">
        {/* 欢迎区域 */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">
            欢迎回来，{user?.user_metadata?.full_name || user?.email}
          </h1>
          <p className="text-muted-foreground">
            继续您的留学申请准备之旅
          </p>
        </div>

        {/* 统计卡片 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <Card className="shadow-card hover:shadow-hover transition-all duration-300">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">成绩单</CardTitle>
              <Calculator className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-primary">{stats.transcripts ?? "—"}</div>
              <p className="text-xs text-muted-foreground">
                {stats.transcripts === null ? "成绩单数量暂不可用" : "已创建成绩单数量"}
              </p>
            </CardContent>
          </Card>

          <Card className="shadow-card hover:shadow-hover transition-all duration-300">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">申请记录</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-primary">{stats.applications ?? "—"}</div>
              <p className="text-xs text-muted-foreground">
                {stats.applications === null ? "申请记录数量暂不可用" : "已创建申请记录数量"}
              </p>
            </CardContent>
          </Card>

          <Card className="shadow-card hover:shadow-hover transition-all duration-300">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">院校匹配</CardTitle>
              <Target className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <Link to="/university-match" className="text-xl font-bold text-primary hover:underline">开始匹配</Link>
              <p className="text-xs text-muted-foreground">按条件查看匹配结果</p>
            </CardContent>
          </Card>

          <Card className="shadow-card hover:shadow-hover transition-all duration-300">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">最新成绩单 GPA</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-primary">
                {stats.latestGpa !== null ? stats.latestGpa.toFixed(2) : "—"}
              </div>
              <p className="text-xs text-muted-foreground">
                {stats.latestTranscriptName ?? "无可用成绩单"} · {stats.latestGpaScale ?? "计分口径未知"} · 非累计 GPA
              </p>
            </CardContent>
          </Card>
        </div>

        {/* 快速操作 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-primary" />
                快速开始
              </CardTitle>
              <CardDescription>
                选择您想要使用的功能
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Link to="/gpa-calculator">
                <Button className="w-full justify-start" variant="outline">
                  <Calculator className="mr-2 h-4 w-4" />
                  GPA计算器
                </Button>
              </Link>
              <Link to="/university-match">
                <Button className="w-full justify-start" variant="outline">
                  <School className="mr-2 h-4 w-4" />
                  院校匹配
                </Button>
              </Link>
              <Link to="/document-generator">
                <Button className="w-full justify-start" variant="outline">
                  <FileText className="mr-2 h-4 w-4" />
                  材料生成
                </Button>
              </Link>
              <Link to="/profile">
                <Button className="w-full justify-start" variant="outline">
                  <User className="mr-2 h-4 w-4" />
                  个人资料
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Award className="h-5 w-5 text-primary" />
                申请准备状态
              </CardTitle>
              <CardDescription>
                基于已创建记录的状态，不代表申请完成度
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <div className="flex justify-between mb-2">
                  <span className="text-sm font-medium">成绩单录入</span>
                  <Badge variant={stats.transcripts !== null && stats.transcripts > 0 ? "default" : "secondary"}>
                    {stats.transcripts === null ? "状态未知" : stats.transcripts > 0 ? "已录入" : "待录入"}
                  </Badge>
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-2">
                  <span className="text-sm font-medium">院校选择</span>
                  <Badge variant="secondary">未统计</Badge>
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-2">
                  <span className="text-sm font-medium">申请材料</span>
                  <Badge variant={stats.applications !== null && stats.applications > 0 ? "default" : "secondary"}>
                    {stats.applications === null ? "状态未知" : stats.applications > 0 ? "已创建记录" : "待开始"}
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

      </div>
    </div>
  );
};

export default Dashboard;
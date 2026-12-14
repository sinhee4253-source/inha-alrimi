package kr.inha.alrimi;
import android.app.*;
import android.os.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.concurrent.*;

public class MainActivity extends Activity {
 private LinearLayout root,body;private TextView title,summary,lesson;private WebView web;private String screen="today";private final ExecutorService io=Executors.newSingleThreadExecutor();private int generation=0;
 private int bg,ink,accent;private ValueCallback<Uri[]> pendingFile;
 int dp(int x){return (int)(getResources().getDisplayMetrics().density*x+.5f);}
 @Override public void onCreate(Bundle state){super.onCreate(state);boolean dark=(getResources().getConfiguration().uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;bg=Color.parseColor(dark?"#141a1c":"#f4f7f5");ink=Color.parseColor(dark?"#e7f0eb":"#182722");accent=Color.parseColor(dark?"#95d5b3":"#23654c");getWindow().setStatusBarColor(bg);getWindow().setNavigationBarColor(bg);getWindow().getDecorView().setSystemUiVisibility(dark?0:View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
 root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(bg);setContentView(root);
 title=text("인하부고",23,true);title.setPadding(dp(18),dp(12),dp(18),dp(12));root.addView(title);
 body=new LinearLayout(this);body.setOrientation(LinearLayout.VERTICAL);root.addView(body,new LinearLayout.LayoutParams(-1,0,1));
 LinearLayout nav=new LinearLayout(this);for(String[] tab:new String[][]{{"오늘","today"},{"전체 기능","web"},{"기기 설정","settings"}}){Button b=button(tab[0]);nav.addView(b,new LinearLayout.LayoutParams(0,dp(56),1));b.setOnClickListener(v->show(tab[1]));}root.addView(nav);SchoolData.schedule(this);show("today");}
 TextView text(String s,int size,boolean bold){TextView v=new TextView(this);v.setText(s);v.setTextSize(size);v.setTextColor(ink);if(bold)v.setTypeface(null,android.graphics.Typeface.BOLD);return v;}
 Button button(String s){Button b=new Button(this);b.setText(s);b.setTextColor(accent);b.setAllCaps(false);return b;}
 void clear(){body.removeAllViews();}
 LinearLayout scroll(){ScrollView sc=new ScrollView(this);LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);l.setPadding(dp(18),dp(12),dp(18),dp(20));sc.addView(l);body.addView(sc,new LinearLayout.LayoutParams(-1,-1));return l;}
 void show(String next){screen=next;generation++;if(web!=null&&web.getParent()!=null)((android.view.ViewGroup)web.getParent()).removeView(web);clear();
 if(next.equals("web")){title.setText("학교생활");if(web==null)makeWeb();body.addView(web,new LinearLayout.LayoutParams(-1,-1));return;}
 if(next.equals("settings")){title.setText("기기 설정");settings();return;}
 title.setText("인하부고");LinearLayout l=scroll();l.addView(text(SchoolData.dayLabel()+" · "+SchoolData.klass(this).replace("-","학년 ")+"반",18,true));
 summary=text("",13,false);l.addView(summary);lesson=text("",20,false);lesson.setLineSpacing(dp(12),1);lesson.setPadding(0,dp(18),0,dp(18));l.addView(lesson);
 Button refresh=button("새로고침");l.addView(refresh);refresh.setOnClickListener(v->refresh());display(SchoolData.cached(this));refresh();}
 void display(SchoolData.Day d){if(!screen.equals("today"))return;lesson.setText(d.lessons);summary.setText(d.status+(d.fetched.isEmpty()?"":" · 수집 "+d.fetched));}
 void refresh(){int g=generation;io.submit(()->{SchoolData.Day d=SchoolData.refresh(getApplicationContext(),true);SchoolWidget.update(getApplicationContext(),d);runOnUiThread(()->{if(g==generation&&!isFinishing())display(d);});});}
 void settings(){LinearLayout l=scroll();l.addView(text("학급 선택",18,true));EditText grade=new EditText(this),room=new EditText(this);grade.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);room.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);String[] k=SchoolData.klass(this).split("-");grade.setText(k[0]);room.setText(k[1]);grade.setHint("학년 (1~3)");room.setHint("반 (1~30)");l.addView(grade);l.addView(room);Button save=button("학급 저장");l.addView(save);save.setOnClickListener(v->{try{int g=Integer.parseInt(grade.getText().toString()),r=Integer.parseInt(room.getText().toString());if(g<1||g>3||r<1||r>30)throw new Exception();SchoolData.prefs(this).edit().putString("class",g+"-"+r).remove("baseline.key").apply();SchoolWidget.update(this,SchoolData.cached(this));show("today");}catch(Exception e){Toast.makeText(this,"학년과 반을 확인하세요",Toast.LENGTH_SHORT).show();}});
 Switch alerts=new Switch(this);alerts.setText("오늘 시간표 변경 기기 알림");alerts.setTextColor(ink);alerts.setChecked(SchoolData.prefs(this).getBoolean("alerts",false));l.addView(alerts);alerts.setOnCheckedChangeListener((v,on)->{SchoolData.prefs(this).edit().putBoolean("alerts",on).apply();if(on&&Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},40);});
 l.addView(text("기기 절전 정책에 따라 확인은 약 30분 이상 간격으로 지연될 수 있습니다. 첫 수집은 알리지 않습니다.",13,false));Button widget=button("홈 화면 위젯 추가");l.addView(widget);widget.setOnClickListener(v->{android.appwidget.AppWidgetManager m=android.appwidget.AppWidgetManager.getInstance(this);if(m.isRequestPinAppWidgetSupported())m.requestPinAppWidget(new ComponentName(this,SchoolWidget.class),null,null);else Toast.makeText(this,"홈 화면을 길게 눌러 위젯을 추가하세요",Toast.LENGTH_LONG).show();});
 l.addView(text("웹앱 기록은 자동 이전되지 않습니다. 기존 웹앱 설정에서 JSON 백업 후 전체 기능 탭에서 복원할 수 있습니다. 학급은 두 화면에서 각각 설정하세요.",13,false));}
 void makeWeb(){web=new WebView(this);WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setJavaScriptCanOpenWindowsAutomatically(false);
 web.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){Uri u=req.getUrl();if("https".equals(u.getScheme())&&"sinhee4253-source.github.io".equals(u.getHost())&&u.getPath()!=null&&u.getPath().startsWith("/inha-alrimi/"))return false;if(req.isForMainFrame()&&"https".equals(u.getScheme())){try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}}return true;}});
 web.setWebChromeClient(new WebChromeClient(){@Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){if(pendingFile!=null)pendingFile.onReceiveValue(null);pendingFile=callback;try{Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("application/json");startActivityForResult(i,41);return true;}catch(Exception e){pendingFile=null;callback.onReceiveValue(null);return true;}}});web.loadUrl(SchoolData.ROOT);}
 @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(request==41&&pendingFile!=null){ValueCallback<Uri[]> cb=pendingFile;pendingFile=null;cb.onReceiveValue(result==RESULT_OK&&data!=null&&data.getData()!=null?new Uri[]{data.getData()}:null);}}
 @Override public void onBackPressed(){if(screen.equals("web")&&web!=null&&web.canGoBack()){web.goBack();return;}if(!screen.equals("today")){show("today");return;}super.onBackPressed();}
 @Override protected void onDestroy(){io.shutdownNow();if(web!=null){if(web.getParent()!=null)((android.view.ViewGroup)web.getParent()).removeView(web);web.destroy();}super.onDestroy();}
}

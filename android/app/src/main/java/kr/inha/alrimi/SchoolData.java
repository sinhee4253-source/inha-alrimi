package kr.inha.alrimi;
import android.content.*;
import android.app.job.*;
import android.app.*;
import android.os.Build;
import org.json.*;
import java.net.*;
import java.io.*;
import java.time.*;
import java.util.*;

final class SchoolData {
 static final String ROOT="https://sinhee4253-source.github.io/inha-alrimi/";
 static final int JOB=4001;
 static android.content.SharedPreferences prefs(Context c){return c.getSharedPreferences("school",0);}
 static String klass(Context c){return prefs(c).getString("class","1-7");}
 static String date(){return LocalDate.now(ZoneId.of("Asia/Seoul")).toString();}
 static String dayLabel(){return LocalDate.now(ZoneId.of("Asia/Seoul")).format(java.time.format.DateTimeFormatter.ofPattern("M월 d일 (E)",Locale.KOREAN));}
 static final class Day {
  final String date,klass,lessons,status,signature,fetched;
  final boolean fresh;
  Day(String date,String klass,String lessons,String status,String signature,String fetched,boolean fresh){this.date=date;this.klass=klass;this.lessons=lessons;this.status=status;this.signature=signature;this.fetched=fetched;this.fresh=fresh;}
 }
 static JSONObject read() throws Exception {return readFile("classes");}
 static JSONObject readFile(String name) throws Exception {
  HttpURLConnection conn=(HttpURLConnection)new URL(ROOT+"data/"+name+".json").openConnection();
  conn.setConnectTimeout(12000);conn.setReadTimeout(12000);conn.setInstanceFollowRedirects(false);
  try{
   if(conn.getResponseCode()!=200)throw new IOException("HTTP "+conn.getResponseCode());
   try(InputStream in=conn.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
    byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1){out.write(buf,0,n);if(out.size()>8000000)throw new IOException("자료 크기 초과");}
    return new JSONObject(out.toString("UTF-8"));
   }
  }finally{conn.disconnect();}
 }
 static Day parse(JSONObject data,String k,String today) throws Exception {
  JSONObject c=data.getJSONObject("classes").optJSONObject(k);
  if(c==null)throw new IOException("학급 자료 없음");
  JSONObject weeks=c.getJSONObject("weeks");String monday=LocalDate.parse(today).with(java.time.DayOfWeek.MONDAY).toString();
  JSONObject week=weeks.optJSONObject(monday);
  if(week==null)throw new IOException("이번 주 자료 미수신");
  JSONArray days=week.getJSONArray("days");JSONObject day=null;
  for(int i=0;i<days.length();i++){JSONObject d=days.getJSONObject(i);if(today.equals(d.optString("date"))){day=d;break;}}
  if(day==null)throw new IOException("오늘 수업 자료 미수신");
  JSONArray list=day.getJSONArray("lessons");StringBuilder lines=new StringBuilder(),sig=new StringBuilder();boolean missing=false;
  for(int i=0;i<list.length();i++){
   JSONObject l=list.getJSONObject(i);String st=l.optString("status"),sub=l.optString("subject","");int p=l.optInt("period",i+1);
   if("missing".equals(st)){missing=true;continue;}
   if("lesson".equals(st)){if(lines.length()>0)lines.append("\n");lines.append(p).append("교시  ").append(sub);if(l.optBoolean("changed"))lines.append("  · 변경");}
   sig.append(p).append(':').append(st).append(':').append(sub).append(':').append(l.optString("teacher","")).append(';');
  }
  String fetched=week.optString("fetchedAt","");
  boolean fresh=false;try{long age=java.time.Duration.between(Instant.parse(fetched),Instant.now()).toMinutes();fresh=age>=-5&&age<=1440&&!missing&&!"stale".equals(data.optString("status"))&&!"stale".equals(c.optString("status"));}catch(Exception ignored){}
  if(lines.length()==0)lines.append(missing?"시간표 일부 미수신":"등록된 수업 없음");
  return new Day(today,k,lines.toString(),fresh?"수집 자료":"저장 자료 · 갱신 확인 필요",sig.toString(),fetched,fresh);
 }
 static Day cached(Context c){
  android.content.SharedPreferences p=prefs(c);String k=klass(c),today=date();
  if(!today.equals(p.getString("cache.date",""))||!k.equals(p.getString("cache.class","")))return new Day(today,k,"오늘 시간표 미수신","앱에서 새로고침","","",false);
  return new Day(today,k,p.getString("cache.lessons",""),"마지막 저장 자료",p.getString("cache.signature",""),p.getString("cache.fetched",""),false);
 }
 static synchronized Day refresh(Context c,boolean alert) {
  String k=klass(c),today=date();try{
   Day d=parse(read(),k,today);if(!k.equals(klass(c))||!today.equals(date()))return cached(c);
   android.content.SharedPreferences p=prefs(c);
   String key=k+"|"+today;
   String last=p.getString("baseline.key",""),sig=p.getString("baseline.signature","");
   android.content.SharedPreferences.Editor e=p.edit().putString("cache.date",today).putString("cache.class",k).putString("cache.lessons",d.lessons).putString("cache.signature",d.signature).putString("cache.fetched",d.fetched);
   if(d.fresh){e.putString("baseline.key",key).putString("baseline.signature",d.signature);}
   e.apply();
   if(alert&&d.fresh&&key.equals(last)&&!sig.isEmpty()&&!sig.equals(d.signature)&&p.getBoolean("alerts",false))notifyChange(c);
   return d;
  }catch(Exception ex){return cached(c);}
 }
 static void notifyChange(Context c){
  if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)return;
  NotificationManager nm=c.getSystemService(NotificationManager.class);
  nm.createNotificationChannel(new NotificationChannel("changes","시간표 변경",NotificationManager.IMPORTANCE_DEFAULT));
  PendingIntent pi=PendingIntent.getActivity(c,1,new Intent(c,MainActivity.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  nm.notify(40,new Notification.Builder(c,"changes").setSmallIcon(R.drawable.ic_school).setContentTitle("오늘 시간표가 변경됐어요").setContentText("알리미에서 변경된 수업을 확인하세요.").setContentIntent(pi).setAutoCancel(true).build());
 }
 static void schedule(Context c){
  try { JobScheduler js=c.getSystemService(JobScheduler.class);if(js==null||js.getPendingJob(JOB)!=null)return;
  int result=js.schedule(new JobInfo.Builder(JOB,new ComponentName(c,RefreshJob.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(30*60*1000L).setPersisted(true).build());if(result!=JobScheduler.RESULT_SUCCESS)android.util.Log.w("InhaAlrimi","Background refresh not scheduled");
  }catch(SecurityException|IllegalStateException|IllegalArgumentException e){android.util.Log.w("InhaAlrimi","Background refresh unavailable; foreground remains usable",e);}
 }
}

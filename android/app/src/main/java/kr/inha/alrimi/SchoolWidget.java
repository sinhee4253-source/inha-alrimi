package kr.inha.alrimi;
import android.appwidget.*;
import android.app.*;
import android.content.*;
import android.widget.RemoteViews;
public class SchoolWidget extends AppWidgetProvider {
 @Override public void onUpdate(Context c,AppWidgetManager m,int[] ids){SchoolData.schedule(c);for(int id:ids)render(c,m,id,SchoolData.cached(c));}
 static void update(Context c,SchoolData.Day d){AppWidgetManager m=AppWidgetManager.getInstance(c);for(int id:m.getAppWidgetIds(new ComponentName(c,SchoolWidget.class)))render(c,m,id,d);}
 static void render(Context c,AppWidgetManager m,int id,SchoolData.Day d){
  RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.school_widget);
  v.setTextViewText(R.id.widget_title,SchoolData.dayLabel()+" · "+d.klass.replace("-","학년 ")+"반");
  v.setTextViewText(R.id.widget_lessons,d.lessons);
  v.setTextViewText(R.id.widget_status,d.status);
  v.setOnClickPendingIntent(R.id.widget_root,PendingIntent.getActivity(c,0,new Intent(c,MainActivity.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE));
  m.updateAppWidget(id,v);
 }
}

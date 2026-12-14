package kr.inha.alrimi;
import android.app.job.*;
public class RefreshJob extends JobService {
 private volatile boolean cancelled;
 @Override public boolean onStartJob(JobParameters p){cancelled=false;new Thread(()->{SchoolData.Day d=SchoolData.refresh(getApplicationContext(),true);if(!cancelled){SchoolWidget.update(getApplicationContext(),d);jobFinished(p,false);}}).start();return true;}
 @Override public boolean onStopJob(JobParameters p){cancelled=true;return true;}
}

package com.dzone.platform;

import com.dzone.platform.PlatformModels.ProcessingJob;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class JobWorker {
  private final PlatformRepository repository;

  public JobWorker(PlatformRepository repository) {
    this.repository = repository;
  }

  @Scheduled(fixedDelay = 250)
  void processQueuedJobs() {
    ProcessingJob job = repository.nextQueuedJob();
    if (job == null) {
      return;
    }
    repository.updateJobStatus(job.id(), "running");
    repository.updateJobStatus(job.id(), "completed");
  }
}


package com.dzone.platform;

import com.dzone.platform.PlatformModels.ProcessingJob;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;

@Component
@ConditionalOnProperty(name = "dzone.storage.mode", havingValue = "independent", matchIfMissing = true)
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


package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import com.example.qlytailieuAI.qlytailieuAI.entity.ProcessingTask;
import lombok.*;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class ProcessingTaskResponse {

    Integer id;
    Integer documentVersionId;
    String taskType;
    String status;
    String errorMessage;
    LocalDateTime startedAt;
    LocalDateTime finishedAt;

    public static ProcessingTaskResponse fromEntity(ProcessingTask task) {
        return ProcessingTaskResponse.builder()
                .id(task.getId())
                .documentVersionId(task.getDocumentVersion().getId())
                .taskType(task.getTaskType())
                .status(task.getStatus())
                .errorMessage(task.getErrorMessage())
                .startedAt(task.getStartedAt())
                .finishedAt(task.getFinishedAt())
                .build();
    }
}
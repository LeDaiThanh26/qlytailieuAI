package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.dto.response.*;
import com.example.qlytailieuAI.qlytailieuAI.service.ProcessingService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping
@RequiredArgsConstructor
public class ProcessingController {

    private final ProcessingService processingService;

    @PostMapping("/documents/{documentId}/processing")
    public ResponseEntity<ProcessingTaskResponse> processDocument(
            @PathVariable Integer documentId
    ) {
        ProcessingTaskResponse response =
                processingService.processDocument(documentId);

        return ResponseEntity
                .status(HttpStatus.ACCEPTED)
                .body(response);
    }

    @GetMapping("/documents/{documentId}/processing")
    public ResponseEntity<List<ProcessingTaskResponse>> getDocumentProcessing(
            @PathVariable Integer documentId
    ) {
        return ResponseEntity.ok(
                processingService.getDocumentProcessing(documentId)
        );
    }

    @GetMapping("/processing-tasks/{taskId}")
    public ResponseEntity<ProcessingTaskResponse> getProcessingTask(
            @PathVariable Integer taskId
    ) {
        return ResponseEntity.ok(
                processingService.getProcessingTask(taskId)
        );
    }

    @PostMapping("/processing-tasks/{taskId}/retry")
    public ResponseEntity<ProcessingTaskResponse> retryProcessingTask(
            @PathVariable Integer taskId
    ) {
        ProcessingTaskResponse response =
                processingService.retryProcessingTask(taskId);

        return ResponseEntity
                .status(HttpStatus.ACCEPTED)
                .body(response);
    }

    @GetMapping("/documents/{documentId}/processing/content")
    public ResponseEntity<ExtractedContentResponse> getExtractedContent(
            @PathVariable Integer documentId
    ) {
        return ResponseEntity.ok(
                processingService.getExtractedContent(documentId)
        );
    }

    @GetMapping("/documents/{documentId}/chunks")
    public ResponseEntity<List<DocumentChunkResponse>> getDocumentChunks(
            @PathVariable Integer documentId
    ) {
        return ResponseEntity.ok(
                processingService.getDocumentChunks(documentId)
        );
    }
}

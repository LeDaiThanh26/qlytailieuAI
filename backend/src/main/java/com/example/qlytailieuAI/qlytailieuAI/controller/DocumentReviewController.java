package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.ApiResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.RejectReviewRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.ReviewResponse;
import com.example.qlytailieuAI.qlytailieuAI.service.DocumentReviewService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping
@RequiredArgsConstructor
public class DocumentReviewController {

    private final DocumentReviewService reviewService;

    @GetMapping("/admin/reviews")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<List<ReviewResponse>> getReviews(
            @RequestParam(required = false) String status
    ) {

        return ApiResponse.<List<ReviewResponse>>builder()
                .message("Get reviews successfully")
                .data(reviewService.getReviews(status))
                .build();
    }

    @GetMapping("/admin/reviews/{reviewId}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<ReviewResponse> getReviewDetail(
            @PathVariable Integer reviewId
    ) {

        return ApiResponse.<ReviewResponse>builder()
                .message("Get review detail successfully")
                .data(reviewService.getReviewDetail(reviewId))
                .build();
    }

    @PostMapping("/admin/reviews/{reviewId}/approve")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<ReviewResponse> approveReview(
            @PathVariable Integer reviewId
    ) {

        return ApiResponse.<ReviewResponse>builder()
                .message("Approve document successfully")
                .data(reviewService.approveReview(reviewId))
                .build();
    }

    @PostMapping("/admin/reviews/{reviewId}/reject")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<ReviewResponse> rejectReview(
            @PathVariable Integer reviewId,
            @Valid @RequestBody RejectReviewRequest request
    ) {

        return ApiResponse.<ReviewResponse>builder()
                .message("Reject document successfully")
                .data(reviewService.rejectReview(reviewId, request))
                .build();
    }

    @GetMapping("/documents/{documentId}/reviews")
    public ApiResponse<List<ReviewResponse>> getReviewHistory(
            @PathVariable Integer documentId
    ) {

        return ApiResponse.<List<ReviewResponse>>builder()
                .message("Get document review history successfully")
                .data(reviewService.getReviewHistory(documentId))
                .build();
    }
}
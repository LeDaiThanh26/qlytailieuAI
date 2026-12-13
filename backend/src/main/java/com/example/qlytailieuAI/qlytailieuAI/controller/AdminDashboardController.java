package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.ApiResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AdminDashboardResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AdminFeedbackResponse;
import com.example.qlytailieuAI.qlytailieuAI.service.AdminDashboardService;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/admin")
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
@PreAuthorize("hasAuthority('ROLE_ADMIN')")
public class AdminDashboardController {

    AdminDashboardService adminDashboardService;

    @GetMapping("/dashboard/stats")
    public ApiResponse<AdminDashboardResponse> getDashboardStats() {
        return ApiResponse.<AdminDashboardResponse>builder()
                .data(adminDashboardService.getDashboardStats())
                .build();
    }

    @GetMapping("/feedbacks")
    public ApiResponse<List<AdminFeedbackResponse>> getFeedbacks(
            @RequestParam(required = false) String rating
    ) {
        return ApiResponse.<List<AdminFeedbackResponse>>builder()
                .data(adminDashboardService.getFeedbacks(rating))
                .build();
    }
}

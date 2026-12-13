package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.ApiResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.ActivityLogResponse;
import com.example.qlytailieuAI.qlytailieuAI.service.ActivityLogService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping
@RequiredArgsConstructor
public class ActivityLogController {

    private final ActivityLogService activityLogService;

    @GetMapping("/activity-logs")
    public ApiResponse<List<ActivityLogResponse>> getMyActivityLogs() {

        return ApiResponse.<List<ActivityLogResponse>>builder()
                .message("Get activity logs successfully")
                .data(activityLogService.getMyActivityLogs())
                .build();
    }

    @GetMapping("/admin/activity-logs")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<List<ActivityLogResponse>> getAllActivityLogs() {

        return ApiResponse.<List<ActivityLogResponse>>builder()
                .message("Get system activity logs successfully")
                .data(activityLogService.getAllActivityLogs())
                .build();
    }
}
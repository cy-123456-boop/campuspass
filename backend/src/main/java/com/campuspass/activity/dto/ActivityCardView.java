package com.campuspass.activity.dto;

import java.time.LocalDateTime;

public record ActivityCardView(Long id, String title, String location,
                               LocalDateTime startTime, LocalDateTime endTime) {
}

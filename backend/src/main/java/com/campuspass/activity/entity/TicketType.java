package com.campuspass.activity.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("ticket_type")
public class TicketType {

    @TableId(type = IdType.AUTO)
    private Long id;

    private Long activityId;

    private String name;

    private BigDecimal price;

    private Integer stock;

    private Integer remaining;

    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;
}

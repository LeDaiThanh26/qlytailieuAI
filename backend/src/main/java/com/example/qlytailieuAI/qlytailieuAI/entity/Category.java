package com.example.qlytailieuAI.qlytailieuAI.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "DanhMucTaiLieu")
public class Category {

    @Id
    @Column(name = "MaDanhMuc")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaDanhMucCha", referencedColumnName = "MaDanhMuc",
            foreignKey = @ForeignKey(name = "FK_categories_categories"))
    Category parentCategory;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaNguoiTao", referencedColumnName = "MaNguoiDung",
            foreignKey = @ForeignKey(name = "FK_categories_users"))
    User createdByUser;

    @Column(name = "TenDanhMuc", length = 150)
    String name;

    @Column(name = "MoTa", length = 255)
    String description;

    @Column(name = "TrangThai")
    String status;

    @Column(name = "NgayTao")
    LocalDateTime createdAt;

    @Column(name = "NgayCapNhat")
    LocalDateTime updatedAt;

}
